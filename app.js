import {deskMark} from './marks.js'
import {t as tr, en, locale} from './i18n.js'
import {weatherControl} from './outlook.js'
import {outside} from './weather.js'
import {ministry,offices} from './court.js'
import {manualClips,motionKey,reloadMotions,packs,changeMotion} from './motion.js'
import {importSkin} from './import-skin.js'
import {looks,readLook,saveLook,validLook,profile,reloadSkins,skinKey} from './layout.js'
import {roster} from './models.js'
import {progressMeter,activityLog,capacityRows,actor,deskPost,describe,taskLine,stateIcon} from './identity.js'
import {makeScene} from './scene.js?intro=1'
import {timeline,englishDemo} from './demo.js'
import {deliveryInbox,attentionLine,groupHandoffs,visitFeed,visitSeries} from './collab.js'

if(en){
  document.title='Agent Office'
  for(const node of document.querySelectorAll('[data-en]'))node.textContent=node.dataset.en
  for(const attr of ['aria-label','title']){
    for(const node of document.querySelectorAll('[data-en-'+attr+']'))
      node.setAttribute(attr,node.getAttribute('data-en-'+attr))
  }
}

import {mountDemo} from './pages.js?intro=1'
const room=null
const $=id=>document.getElementById(id)
const create=(tag,cl='',txt='')=>{
  const el=document.createElement(tag)
  el.className=cl
  el.textContent=txt
  return el
}
const format=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
const stamp=t=>t?format.format(t):tr('无时间戳','No timestamp')
const labels={running:tr('工作中','Working'),waiting:tr('等待中','Waiting'),idle:tr('休息中','Idle'),unknown:tr('未知','Unknown')}
const reasons={invalid:tr('收到的状态有误','Invalid status'),stale:tr('状态已过期','Status out of date'),conflict:tr('两份状态对不上','Conflicting status reports'),missing:tr('还没收到运行消息','No activity reported yet'),offline:tr('暂时连不上数据源','Source unavailable')}
const kinds={dispatch:tr('派单','Assignment'),handoff:tr('交接','Handoff'),report:tr('汇报','Report'),message:tr('对话','Message')}
async function get(url,limit=3000){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),limit)
  try{
    const r=await fetch(room?url+'?project='+encodeURIComponent(room):url,{headers:room?{'X-ACP-Language':locale,'X-ACP':localStorage.getItem('acpSession')||''}:{},cache:'no-store',signal:abort.signal})
    if(!r.ok)throw Error('unavailable')
    return await r.json()
  }finally{clearTimeout(timer)}
}
const config=await (async()=>{
  const embed=$('demo-config')
  if(embed)return JSON.parse(embed.textContent)
  try{return await get('/api/config')}
  catch{
    $('loading').replaceChildren(tr('连接已失效，请从工作室重新打开。','Connection expired. Reopen the office from Studio.'))
    return null
  }
})()
if(config)start(en&&config.mode==='demo'?englishDemo(config):config)

function start(cfg){
  const staff=roster(cfg),demo=cfg.mode==='demo',tick=demo?timeline(staff,Date.now(),cfg.project):null
  if(room&&parent!==window)parent.postMessage({seats:staff.length},location.origin)
  const byId=new Map(staff.map(m=>[m.id,m]))
  const name=id=>{
    const m=byId.get(id),who=actor(m),job=deskPost(m)
    return who===job?who:job+' · '+who
  }
  document.title=cfg.title+' · '+(demo?tr('演示','Demo'):cfg.example?tr('样例','Sample'):tr('办公室','Office'))
  document.body.classList.toggle('inside',!!room)
  document.querySelector('h1').textContent=cfg.title
  $('roomSign').replaceChildren(create('span','',cfg.sign))
  $('roomSign').classList.toggle('wide',cfg.sign.replace(/[^\x00-\x7f]/g,'xx').length>11)
  $('roomSign').title=cfg.sign
  $('roomSign').classList.toggle('long',cfg.sign.length>6||/[^\x00-\x7F]/.test(cfg.sign)&&cfg.sign.length>4)
  const identity=(m,r)=>describe(m,r,demo)
  $('connect').hidden=true
  $('tour').hidden=!demo||staff.length<2
  $('handoffs').hidden=staff.length<2
  let scene,selected=null,previous=null,playing=null,light=true,show=true,connected=false,data=null
  let filter='all',initialized=false,signature='',pending=[],inFlight=false,poll,turn=0
  const entered=Number(new URLSearchParams(location.search).get('since'))
  const since=Number.isSafeInteger(entered)&&entered>0&&!performance.getEntriesByType('navigation').some(n=>n.type==='reload')?
    entered:Math.trunc(performance.timeOrigin)
  const journal=activityLog()
  let activitySeat=''
  const feed=visitFeed(since), visitTickets=new WeakMap()
  let lastVisit=0
  let follow=null
  const inbox=deliveryInbox({trigger:$('handoffs'),name,stamp,replay:(first,...next)=>deliver(first,true,next)})
  let events=[],signals=new Map(),seen=new Set(),motionOK=!matchMedia('(prefers-reduced-motion: reduce)').matches
  const marks=Object.fromEntries(Object.keys(labels).map(state=>{
    const tag=create('i')
    tag.innerHTML=stateIcon(state)
    return [state,tag.innerHTML]
  }))
  const plates=create('div','nameplates')
  $('bubbles').before(plates)
  const cards=staff.map(m=>{
    const plate=create('button','desk-post',deskPost(m))
    plate.dataset.lead=m.chief
    plate.title=name(m.id)
    plate.tabIndex=-1
    plate.setAttribute('aria-label',deskPost(m)+tr('，查看工位',', view desk'))
    plate.onclick=()=>select('seat',m.id)
    plates.append(plate)
    const btn=create('button','bubble')
    btn.dataset.lead=m.chief
    const title=create('strong')
    if(m.chief)title.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" class="crown"><use href="#crown"/></svg>')
    else if(m.program)title.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" class="terminal" viewBox="0 0 16 16"><path d="m2.5 4 4 4-4 4M8 12h5.5"/></svg>')
    const activity=create('i','presence')
    activity.setAttribute('aria-hidden','true')
    const executor=create('em','',actor(m))
    title.append(executor,activity)
    btn.dataset.kind=m.program?'program':'agent'
    const model=create('small','model-label')
    const state=create('span','description'),value=create('b')
    state.append(value)
    btn.append(title,model,state)
    btn.onclick=()=>select('seat',m.id)
    $('bubbles').append(btn)
    return {btn,plate,executor,state,value,m,activity,model,changed:0,content:''}
  })
  function status(m){
    const r=signals.get(m.id)
    if(!connected)return {state:'unknown',reason:'offline'}
    if(!r)return {state:'unknown',reason:'missing'}
    if(!['running','idle','waiting'].includes(r.state))return {...r,state:'unknown'}
    if(!Number.isSafeInteger(r.at)||Date.now()-r.at>cfg.staleMs||r.at>Date.now()+1500)
      return {state:'unknown',reason:'stale',at:r.at}
    return r
  }
  function sentences(r){
    if(r.state==='unknown')return [r.source==='主控尚未绑定运行会话'?tr(r.source,'Controller not connected to a session'):reasons[r.reason]||(room==='v5'?tr('队列没有忙闲信号','No activity reported by the queue'):tr('未收到运行信号','No activity reported'))]
    if(r.state==='idle')return [r.eventAt?tr('本轮已完成，等下一次请求','Finished this round. Ready for the next request.'):tr('这会儿没有任务','No task right now')]
    if(r.state==='waiting')return [r.task||tr('我在等人回复，才能继续','Waiting for a reply')]
    const lines=r.tasks?.length?[...r.tasks]:r.task?[r.task]:[]
    if(!lines.length)return [tr('任务在跑，还没收到说明','Running without a description')]
    if(r.count>lines.length)lines.push(tr('还有任务没收到说明','Some tasks have no description yet'))
    return lines
  }
  function project(){
    const p=connected&&data?.project
    if(!p||!p.stage||!p.summary)return null
    const age=Date.now()-p.at
    return demo||Number.isSafeInteger(p.at)&&age>=-1500&&age<=cfg.staleMs?p:null
  }
  function wall(){
    const p=project(),stage=p?.stage||tr('阶段待确认','Stage unknown')
    const track=$('steps'),bar=$('completion'),meter=progressMeter(p)
    const key=JSON.stringify([stage,meter])
    if(track.dataset.key===key)return
    track.dataset.key=key
    scene?.progress({stage,meter})
    $('stage').textContent=stage
    $('stage').title=stage
    track.replaceChildren()
    track.hidden=meter?.mode!=='steps'
    bar.hidden=meter?.mode!=='ratio'
    if(!track.hidden)for(let i=1;i<=meter.total;i++)
      track.append(create('i',i<meter.value?'past':i===meter.value?'current':''))
    if(!bar.hidden)bar.style.setProperty('--fraction',100*meter.value/meter.total+'%')
    $('milestone').setAttribute('aria-description',[stage,meter?.label].filter(Boolean).join(tr('，',', ')))
  }
  function progressPanel(){
    const p=project(),body=panel(tr('项目进度','Progress'))
    const waits=staff.filter(m=>status(m).state==='waiting')
    const key=JSON.stringify(['project',connected,p&&{...p,at:0},waits.map(m=>[m.id,status(m).task])])
    $('foot').textContent=p?(demo?tr('演示项目 · 使用模拟数据','Demo project · Simulated data'):p.source+tr('  ·  采样 ','  ·  Updated ')+stamp(p.at)):tr('项目阶段由独立的进度记录提供。','The project stage comes from a separate progress report.')
    if(signature===key)return
    signature=key
    if(!p){
      body.replaceChildren(create('p','note',!connected?tr('暂时连不上项目数据源。','The project source is unavailable.'):
        data?.issues?.includes('project')||data?.project?tr('项目记录已经过期或不完整，等下一次更新。','The project record is out of date or incomplete. Waiting for an update.'):tr('还没收到项目进度，暂时无法确认做到哪一步。','No progress report yet.')))
      return
    }
    const top=body.scrollTop,headline=create('section','stage-summary')
    const title=[p.name||cfg.sign,progressMeter(p)?.label].filter(Boolean).join('　·　')
    if(title)headline.append(create('small','',title))
    headline.append(create('h3','',p.stage),create('p','',p.summary))
    const sections=[headline]
    for(const [name,txt,cl] of [[tr('已经做完','Completed'),p.done,'done'],[tr('下一步','Next'),p.next,'next']]){
      if(!txt)continue
      const row=create('section','stage-row '+cl)
      row.append(create('h3','',name),create('p','',txt))
      sections.push(row)
    }
    if(waits.length){
      sections.push(create('h3','recents',tr('正在等什么','Waiting on')))
      for(const m of waits){
        const link=create('button','waiting-link',deskPost(m)+' · '+sentences(status(m))[0])
        link.onclick=()=>select('seat',m.id)
        sections.push(link)
      }
    }
    body.replaceChildren(...sections)
    body.scrollTop=top
  }
  function render(){
    wall()
    const observedAt=Date.now()
    const totals={running:0,idle:0,waiting:0,unknown:0}
    for(const card of cards){
      const {btn,value,m,activity,model}=card
      const r=status(m),desc=identity(m,r),lines=sentences(r),key=JSON.stringify([r.state,desc.model,desc.detail,lines])
      if(data)journal.sample(m,r,observedAt)
      if(card.content!==key){
        card.content=key
        card.changed=performance.now()
        const previous=!m.program&&['waiting','idle'].includes(r.state)&&r.lastModel
        model.textContent=desc.model||(previous?tr('上次 · ','Last · ')+previous:'')
        model.hidden=!model.textContent
        btn.title=[desc.post,desc.detail,...(['running','waiting'].includes(r.state)?lines:[])].join('\n')
      }
      const txt=taskLine(r,Math.floor((performance.now()-card.changed)/5000))
      totals[r.state]++
      const mark=deskMark(m,r,demo)
      if(card.mark!==mark||value.textContent!==txt||btn.dataset.state!==r.state||card.detail!==desc.detail){
        value.textContent=txt
        card.state.hidden=!txt
        if(btn.dataset.state!==r.state){
          btn.dataset.state=r.state
          btn.dataset.mode=r.state==='running'?'typing':r.state==='idle'?'rest':r.state
          activity.innerHTML=stateIcon(r.state)
        }
        card.detail=desc.detail
        btn.setAttribute('aria-label',[desc.post,desc.detail,labels[r.state],txt,tr('查看详情','View details')].filter(Boolean).join(tr('，',', ')))
        card.mark=mark
        scene?.state(m.id,r.state,mark)
      }
    }
    const live=totals.running+tr(' 工作',' working')+(totals.waiting?' · '+totals.waiting+tr(' 等待',' waiting'):'')+' · '+totals.idle+tr(' 休息',' idle')+(totals.unknown?' · '+totals.unknown+tr(' 未知',' unknown'):'')
    if($('live').title!==live+tr('，查看团队状态',', view team status')){
      $('live').replaceChildren(...['running','waiting','idle','unknown'].filter(k=>totals[k]).map(k=>{
        const count=create('span','tally',String(totals[k]))
        count.dataset.state=k
        count.insertAdjacentHTML('afterbegin',stateIcon(k))
        return count
      }))
      $('live').setAttribute('aria-label',live+tr('，查看团队状态',', view team status'))
    }
    $('live').dataset.ok=!totals.unknown
    $('live').title=live+tr('，查看团队状态',', view team status')
    $('mode').textContent=demo?tr('演示','Demo'):cfg.example?tr('样例','Sample'):!connected?tr('未连接','Offline'):data?.issues?.length?tr('待核对','Needs review'):tr('实时','Live')
    $('mode').dataset.live=!demo&&!cfg.example&&connected
    $('mode').dataset.bad=!demo&&(!connected||Boolean(data?.issues?.length))
    $('time').textContent=stamp(Date.now()).slice(0,5)
    drawPanel()
  }
  function ingest(packet){
    if(!Array.isArray(packet.agents)||!Array.isArray(packet.events))throw Error()
    data=packet
    signals=new Map(data.agents.map(a=>[a.id,a]))
    events=data.events.filter(e=>byId.has(e.src)&&byId.has(e.dst)&&e.src!==e.dst&&kinds[e.type]&&e.text)
    inbox.update(events)
    if(demo){
      for(const e of [...events].reverse()){
        if(seen.has(e.id))continue
        seen.add(e.id)
        if(!e.id.startsWith("review-")&&initialized&&motionOK&&!playing&&!selected&&Date.now()-lastVisit>21000)pending.push(e)
      }
      initialized=true
      if(seen.size>4096)seen=new Set(events.map(e=>e.id))
    }else{
      if(data.observe)for(const e of events)visitTickets.set(e,data.observe)
      feed.push(events,Date.now())
    }
    connected=true
    pump()
  }
  // Only the optional local onboarding service requests these observations.
  // The endpoint cannot mutate tasks or provide the owner session to another client.
  function observed(ticket,payload){
    if(!ticket||!room||demo||cfg.example||document.hidden)return
    fetch('/api/observed',{method:'POST',headers:{'Content-Type':'application/json',
      'X-ACP':localStorage.getItem('acpSession')||''},
      body:JSON.stringify({project:room,ticket,...payload})}).catch(()=>{})
  }
  function observeFrame(){
    const ticket=data?.observe
    if(!ticket||!connected||!scene||!document.body.classList.contains('ready'))return
    observed(ticket,{seats:cards.map(c=>({id:c.m.id,state:c.btn.dataset.state,
      model:c.btn.dataset.state==='running'?c.model.textContent:'',line:c.state.hidden?'':c.value.textContent,
      executor:c.executor.textContent,post:c.plate.textContent,kind:c.btn.dataset.kind,
      mark:c.activity.innerHTML===marks[c.btn.dataset.state]?c.btn.dataset.state:'',
      mode:c.btn.dataset.mode})),
      stage:$('stage').textContent,reduced:!motionOK})
  }
  async function refresh(){
    if(inFlight||document.hidden)return
    inFlight=true
    clearTimeout(poll)
    try{ingest(demo?tick(Date.now()):await get('/api/snapshot',Math.min(cfg.staleMs,3500)))}
    catch{connected=false;pending=[]}
    finally{
      inFlight=false
      poll=setTimeout(refresh,cfg.pollMs)
      render()
      observeFrame()
    }
  }
  function pump(){
    if(!scene||!connected||document.hidden||selected||playing||document.querySelector("dialog[open]"))return
    if(!demo){
      const event=feed.take(Date.now())
      if(event)deliver(event,false)
      return
    }
    while(pending.length){
      const e=pending.shift()
      if(Date.now()-e.at<60000){deliver(e,false);return}
    }
  }
  function icon(id,symbol,title){
    const btn=$(id)
    btn.querySelector('use').setAttribute('href','#'+symbol)
    btn.setAttribute('aria-label',title)
    btn.title=title
  }
  function deliver(e,replay,next=[]){
    if(!scene||playing||!e)return
    follow=next
    previous=selected
    select(null)
    playing=e
    document.body.classList.add('delivery')
    $('transport').hidden=false
    const direction=name(e.src)+'  →  '+name(e.dst)
    $('direction').textContent=kinds[e.type]+' · '+direction
    $('direction').title=direction
    $('who').textContent=direction+'　'+kinds[e.type]
    $('saying').textContent=e.text
    $('saying').scrollTop=0
    $('replay').textContent=(demo?tr('演示 ','Demo '):cfg.example?tr('样例 ','Sample '):replay?tr('回放 ','Replay '):Date.now()-e.at>12000?tr('按序播放 ','Queued '):tr('实时 ','Live '))+stamp(e.at)
    $('phase').textContent=tr('准备','Preparing · ')+kinds[e.type]
    $('progress').style.transform='scaleX(0)'
    icon('hold','pause',tr('暂停','Pause'))
    const speed=demo||replay||!motionOK?1:feed.length>3?3:feed.length?2.25:1.6
    const ticket=visitTickets.get(e)||data?.observe
    scene.deliver(e,contact=>{
      if(ticket&&contact===7&&playing===e){
        const {id,type,src,dst,ref,at}=e
        observed(ticket,{visit:{id,type,src,dst,ref,at},replay,contact})
      }
      endVisit(false)
    },speed)
  }
  function endVisit(manual){
    if(!playing)return
    const intro=playing.intro
    scene?.stop()
    playing=null
    lastVisit=Date.now()
    $('transport').hidden=$('speech').hidden=true
    document.body.classList.remove('delivery')
    if(intro)window.dispatchEvent(new CustomEvent('intro-end',{detail:{manual}}))
    const back=previous
    previous=null
    const next=follow
    follow=null
    if(next.length&&!manual){deliver(next[0],true,next.slice(1));previous=back;return}
    if(back)select(back.type,back.id)
    else if(!manual||!demo)queueMicrotask(pump)
  }
  $('end').onclick=()=>endVisit(true)
  $('hold').onclick=()=>{
    if(scene?.pause())icon('hold','play',tr('继续','Resume'))
    else icon('hold','pause',tr('暂停','Pause'))
  }
  $('tour').onclick=()=>{pending=[];deliver(events[turn++%events.length],true)}
  function item(e){
    const block=create('article','item exchange')
    const heading=create('h3','',name(e.src)+' → '+name(e.dst))
    const replay=create('button','watch',tr('回放','Replay'))
    replay.setAttribute('aria-label',tr('回放 ','Replay ')+heading.textContent+' '+stamp(e.at))
    replay.onclick=()=>deliver(e,true)
    replay.disabled=!scene
    block.append(heading,create('small','',kinds[e.type]+' · '+new Date(e.at).toLocaleDateString(locale)+' '+stamp(e.at)),create('p','',e.text),replay)
    return block
  }
  function panel(type){
    $('heading').textContent=type
    return $('body')
  }
  function guide(){
    const el=panel(tr('接入你的项目','Connect your project'))
    const box=create('div','guide')
    const prompt=tr('请在当前项目按 ACP Studio 的 AGENTS.md 和《接入与交付》主动完成接入与验收。运行 onboard.py，核对项目名册，绑定当前 Codex、其他运行端与真实调度，验证派单、交接、汇报和状态。用 --check 复验，给出本机入口、报告和未核项。','Follow the ACP Studio AGENTS.md and setup guide for this project. Run onboard.py, check the roster and connect the current Codex session, approved workers and scheduler. Verify assignments, handoffs, reports and status. Run --check again and share the local address, report and outstanding checks.')
    const input=create('textarea')
    input.setAttribute('aria-label',tr('给接入 Agent 的说明','Instructions for the setup agent'))
    input.readOnly=true
    input.value=prompt
    const copy=create('button','roundtrip',tr('复制接入指令','Copy setup instructions'))
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(prompt);copy.textContent=tr('已复制，粘贴给 Agent 即可','Copied. Paste into your agent.')}
      catch{
        input.select()
        copy.textContent=document.execCommand('copy')?tr('已复制，粘贴给 Agent 即可','Copied. Paste into your agent.'):tr('已选中，请复制上面的文字','Selected. Copy the text above.')
      }
    }
    box.append(create('p','note',tr('当前是离线模拟团队。此演示不会扫描本机或调用模型。','This offline demo uses simulated teammates. It does not scan your computer or call models.')),
      create('h3','',tr('1　交给 Agent','1  Send to your agent')),create('p','',tr('解压 ACP-Studio.zip，单独保存项目配置，附上这段说明。','Extract ACP-Studio.zip, save the project configuration separately and include these instructions.')),
      input,copy,create('h3','',tr('2　核对接入结果','2  Check the connection')),
      create('p','',tr('看左上角的模式标识。点击人数和工位，检查信号来源、采样时间和交接内容。','Check the mode at the top left. Select the team count and desks to check the source, update time and handoffs.')))
    el.replaceChildren(box)
    $('foot').textContent=tr('演示文件可以单独观看。接入真实项目需要完整源码包。','The demo runs on its own. Connecting a real project requires the full source package.')
  }
  function logPanel(){
    const body=panel(tr('工作动态','Activity')),rows=journal.rows(events,activitySeat)
    const key=JSON.stringify(['history',activitySeat,rows])
    $('foot').textContent=(demo?tr('模拟动态。','Simulated activity. '):connected?'':tr('连接已断开。','Disconnected. '))+tr('状态变化从打开页面起记录。回放只重现已有交接。','Activity is recorded while this page is open. Replays only show past handoffs.')
    if(signature===key)return
    signature=key
    const top=body.scrollTop
    const choose=body.querySelector('.member-filter')||create('select','member-filter')
    choose.setAttribute('aria-label',tr('按工位筛选动态','Filter activity by desk'))
    if(!choose.options.length){
      choose.add(new Option(tr('全部工位','All desks'),''))
      for(const m of staff)choose.add(new Option(name(m.id),m.id))
    }
    choose.value=activitySeat
    choose.onchange=()=>{activitySeat=choose.value;logPanel();body.scrollTop=0;body.firstChild.focus()}
    const entries=rows.map(row=>{
      if(!row.seat)return item(row)
      const entry=create('article','item observed')
      entry.dataset.state=row.state
      const link=create('button','entry-title',name(row.seat))
      link.onclick=()=>select('seat',row.seat)
      const meta=create('small','',stamp(row.at)+' · '+labels[row.state]+(row.model?' · '+row.model:''))
      entry.append(link,meta)
      const line=row.text||reasons[row.reason]
      if(line)entry.append(create('p','',line))
      return entry
    })
    if(!entries.length)entries.push(create('p','note',tr('还没有状态变化或协作记录。','No activity yet.')))
    if(choose.parentElement!==body)body.replaceChildren(choose,create('div','journal'))
    body.lastElementChild.replaceChildren(...entries)
    body.scrollTop=top
  }
  function capacityPanel(){
    const body=panel(tr('算力与模型','Hardware and models'))
    const groups=capacityRows(staff,status,connected?data?.metrics:null,Date.now(),cfg.staleMs)
    const key=JSON.stringify(['capacity',groups.map(g=>[g.zone,g.people.map(p=>[p.state,p.model]),g.reading])])
    if(signature===key)return
    signature=key
    const top=body.scrollTop
    const blocks=groups.map(g=>{
      const group=create('section','machine')
      const h=create('h3','',g.zone||tr('未分区','Unassigned'))
      h.append(create('small','',g.running+' / '+g.people.length+tr(' 席工作中',' working')))
      group.append(h)
      const sample=g.reading
      if(sample){
        const numbers=[['cpu','CPU','%'],['gpu','GPU','%'],['temperature',tr('温度','Temperature'),'°C']]
        const values=numbers.filter(([k])=>Number.isFinite(sample[k])).map(([k,title,unit])=>title+' '+sample[k]+unit)
        group.append(create('p','reading',values.join('　')),create('small','',sample.source+' · '+stamp(sample.at)))
      }
      for(const {m,state,model} of g.people){
        const link=create('button','call')
        link.dataset.state=state
        const text=create('span','',deskPost(m)),agent=[actor(m),model].filter(Boolean).join(' · ')
        text.append(create('small','',agent))
        link.append(text,create('strong','',labels[state]))
        link.onclick=()=>select('seat',m.id)
        group.append(link)
      }
      return group
    })
    body.replaceChildren(...blocks);body.scrollTop=top
    $('foot').textContent=(demo?tr('模拟团队。','Simulated team. '):'')+(groups.some(g=>g.reading)?
      tr('硬件数值由项目上报。模型只显示当前调用。','Hardware readings come from the project. Only active model calls are shown.'):tr('暂无有效硬件采样。按工位显示运行状态和当前上报的模型。','No current hardware readings. Each desk shows its status and reported model.'))
  }
  function drawPanel(){
    $('panel').hidden=!selected
    if(!selected)return
    const {type,id}=selected
    if(type==='project'){progressPanel();return}
    if(type==='history'){logPanel();return}
    if(type==='capacity'){capacityPanel();return}
    if(type==='guide'){
      if(signature!=='guide'){guide();signature='guide'}
      return
    }
    if(type==='court'){
      const body=panel(tr('三省六部','Imperial Court'))
      if(signature!=='court'){
        signature='court'
        const groups=[{title:tr('御座','Throne'),duty:tr('主持议事','Preside')},...offices,{title:tr('参议','Advisor'),duty:tr('参与议事','Advise')}]
        const items=[]
        for(const [i,group] of groups.entries()){
          const members=staff.filter(m=>ministry(m).title===group.title)
          if(!members.length&&!group.level)continue
          if(i===1||i===4)items.push(create('h3','order',group.level))
          const row=create('section','ministry')
          const label=create('div','seal',group.title)
          label.append(create('small','',group.duty))
          const people=create('div','officials')
          row.append(label,people)
          if(!members.length)people.append(create('small','',tr('未设此岗','Vacant')))
          for(const seat of members){
            const b=create('button','official')
            b.append(create('i','dot'),create('span','',seat.name),create('small'))
            b.onclick=()=>select('seat',seat.id)
            b.dataset.index=staff.indexOf(seat)
            people.append(b)
          }
          items.push(row)
        }
        body.replaceChildren(...items)
      }
      for(const b of body.querySelectorAll('.official')){
        const r=status(staff[Number(b.dataset.index)])
        b.dataset.state=r.state
        b.querySelector('small').textContent=labels[r.state]
        b.title=identity(staff[Number(b.dataset.index)],r).detail+' · '+sentences(r).join(tr('。','. '))
      }
      $('foot').textContent=tr('按项目岗位显示称谓。点击成员查看当前任务与交接。','Titles reflect project roles. Select a member to see their task and handoffs.')
      return
    }
    if(type==='team'){
      const body=panel(tr('团队状态','Team status'))
      const priority={waiting:0,unknown:1,running:2,idle:3}
      const ordered=staff.slice().sort((a,b)=>priority[status(a).state]-priority[status(b).state])
      const key=JSON.stringify(['team',ordered.map(m=>m.id)])
      if(signature!==key){
        signature=key
        body.replaceChildren(...ordered.map(m=>{
          const btn=create('button','monitor-row')
          const line=create('div','line'),h=create('h3')
          h.append(create('i','dot'),deskPost(m))
          line.append(h,create('strong'))
          btn.append(line,create('small'))
          btn.onclick=()=>select('seat',m.id)
          return btn
        }))
      }
      ordered.forEach((m,i)=>{
        const r=status(m),btn=body.children[i]
        btn.dataset.state=r.state
        btn.querySelector('strong').textContent=labels[r.state]
        btn.querySelector('small').textContent=[identity(m,r).detail,r.state!=='idle'&&sentences(r).join(tr('。','. ')),r.at&&tr('采样 ','Updated ')+stamp(r.at)].filter(Boolean).join('　')
      })
      $('foot').textContent=attentionLine(staff.map(m=>({...status(m),name:m.name})))||
        (demo?tr('当前为演示数据，点击任意工位查看详情。','Demo data. Select any desk for details.'):tr('只按运行信号统计。缺失、冲突和过期的状态显示未知。','Status comes from runtime reports. Missing, conflicting or outdated reports appear as unknown.'))
      return
    }
    const seat=type==='seat'?byId.get(id):null
    const r=seat&&status(seat)
    const grouped=!seat&&filter==='grouped'
    const shown=events.filter(e=>seat?(e.src===id||e.dst===id):grouped||filter==='all'||filter===e.type)
    const key=JSON.stringify([document.body.dataset.look,type,id,filter,shown,r?.state,r?.task,r?.tasks,r?.reason,r?.source,r?.eventAt,r?.model,r?.lastModel,r?.count,connected,seat&&project()?.stage])
    if(signature===key){
      if($('sample'))$('sample').textContent=tr('采样 ','Updated ')+stamp(r.at)
      return
    }
    signature=key
    const body=panel(seat?deskPost(seat):tr('对话与交接','Messages and handoffs'))
    const top=body.scrollTop,parts=[]
    if(seat){
      const box=create('section','signal')
      box.dataset.state=r.state
      const h=create('h3')
      h.append(create('i','dot'),labels[r.state])
      const sample=create('small','',tr('采样 ','Updated ')+stamp(r.at))
      sample.id='sample'
      box.append(h,create('div','seat-model',identity(seat,r).detail))
      if(!demo&&r.model&&seat.model&&seat.model!==r.model)box.append(create('small','',tr('项目预设 · ','Project default · ')+seat.model))
      if(r.state!=='idle')for(const line of sentences(r))box.append(create('p','',line))
      const stage=project()?.stage
      if(stage)box.append(create('small','',tr('项目阶段 · ','Project stage · ')+stage))
      if(r.source)box.append(create('small','',tr('来源 · ','Source · ')+r.source))
      if(Number.isInteger(r.count))box.append(create('small','',tr('活跃数 · ','Active · ')+r.count))
      if(r.eventAt)box.append(create('small','',tr('会话事件 ','Session event ')+stamp(r.eventAt)))
      box.append(sample)
      if(document.body.dataset.look==='court'){
        const {title,duty}=ministry(seat)
        parts.push(create('div','role',title+' · '+duty+tr('（展示称谓）',' (display title)')))
      }
      const extra=[seat.name,seat.role].filter(t=>!seat.program&&!seat.codex&&t&&t!==actor(seat)&&t!==deskPost(seat))
      if(seat.zone)extra.push(tr('区域 · ','Zone · ')+seat.zone)
      if(extra.length)parts.push(create('div','role',[...new Set(extra)].join(' · ')))
      parts.push(box)
      const actions=manualClips(seat.chief)
      if(actions.length&&scene){
        const menu=create('div','filters custom-acts')
        menu.setAttribute('aria-label',tr('播放自定义动作','Play custom motion'))
        for(const {pack,clip} of actions){
          const b=create('button','',clip.name)
          b.title=pack+' · '+clip.name
          b.onclick=()=>scene.act(seat.id,clip)
          menu.append(b)
        }
        parts.push(create('h3','recents',tr('自定义动作','Custom motions')),matchMedia('(prefers-reduced-motion: reduce)').matches?
          create('p','note',tr('已开启减少动态效果，暂停播放。','Playback paused while reduced motion is on.')):menu)
      }
      const recent=journal.rows([],id).find(change=>change.text&&change.state==='running')
      if(r.state==='idle'&&recent)box.append(create('small','',tr('上次观察到的任务 · ','Last task · ')+recent.text+' · '+stamp(recent.at)))
      const history=create('button','open-history',tr('查看这个工位的动态','View desk activity'))
      history.onclick=()=>{activitySeat=id;select('history')}
      parts.push(history,create('h3','recents',tr('相关交接','Related handoffs')))
    }else{
      const tabs=create('div','filters')
      for(const [key,tabName] of Object.entries({all:tr('全部','All'),grouped:tr('按任务','By task'),dispatch:tr('派单','Assignment'),handoff:tr('交接','Handoff'),report:tr('汇报','Report'),message:tr('对话','Message')})){
        const btn=create('button','',tabName)
        btn.setAttribute('aria-pressed',key===filter)
        btn.onclick=()=>{filter=key;drawPanel();body.scrollTop=0}
        tabs.append(btn)
      }
      parts.push(tabs)
    }
    if(!shown.length&&!grouped)parts.push(create('p','',connected?tr('还没有相关记录','No records yet'):tr('等待连接数据源','Waiting for a connection')))
    body.replaceChildren(...parts,...(grouped?inbox.items():shown.map(item)))
    body.scrollTop=top
    $('foot').textContent=demo?tr('模拟情景 · 回放不会派发任务。','Demo · Replays do not assign work.'):connected?tr('回放仅重现已记录的交接，不会重复发送消息。','Replays show past handoffs without resending messages.'):tr('数据源已断开，交接列表保留上次读取的记录。','Disconnected. Showing the last available handoffs.')
  }
  function select(type,id){
    if(playing)return
    if(type==='court'&&document.body.dataset.look!=='court')type=null
    if(selected?.type===type&&selected?.id===id)type=null
    selected=type?{type,id}:null
    signature=''
    scene?.select(type==='seat'?id:null)
    $('live').setAttribute('aria-pressed',type==='team')
    $('activity').setAttribute('aria-pressed',type==='history')
    $('capacity').setAttribute('aria-pressed',type==='capacity')
    $('home').setAttribute('aria-pressed',!type)
    $('council').setAttribute('aria-pressed',type==='court')
    $('handoffs').setAttribute('aria-pressed',type==='events')
    $('milestone').setAttribute('aria-expanded',type==='project')
    $('milestone').title=type==='project'?tr('收起项目进度','Hide progress'):tr('展开项目进度','Show progress')
    $('panel').classList.toggle('project-panel',type==='project')
    drawPanel()
    $('body').scrollTop=0
    if(!type)queueMicrotask(pump)
  }
  $('toggle').onclick=()=>{
    show=!show
    $('bubbles').hidden=!show
    $('toggle').setAttribute('aria-pressed',show)
  }
  $('light').onclick=()=>{
    light=!light;document.body.classList.toggle('night',!light)
    icon('light',light?'sun':'moon',light?tr('切换夜景','Switch to night'):tr('切换日景','Switch to day'))
    scene?.day(light)
  }
  if(!document.fullscreenEnabled){$('full').hidden=true;$('full').previousElementSibling.hidden=true}
  $('full').onclick=async()=>{
    try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}
    catch{$('full').hidden=true;$('full').previousElementSibling.hidden=true}
  }
  document.addEventListener('fullscreenchange',()=>icon('full',document.fullscreenElement?'shrink':'expand',document.fullscreenElement?tr('退出全屏','Exit full screen'):tr('全屏','Full screen')))
  window.addEventListener('keydown',e=>{if(e.key==='Escape')playing?endVisit(true):select(null)})
  $('home').onclick=$('close').onclick=()=>select(null)
  $('council').onclick=()=>select('court')
  $('activity').onclick=()=>{activitySeat='';select('history')}
  $('capacity').onclick=()=>select('capacity')
  $('live').onclick=()=>select('team')
  $('milestone').onclick=()=>select('project')
  if(room)window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==parent||!e.data?.ref||playing)return
    const group=groupHandoffs(events).find(g=>g.ref===e.data.ref)
    const [first,...next]=visitSeries(group)
    if(first)deliver(first,true,next)
  })
  $('connect').onclick=()=>select('guide')
  $('handoffs').onclick=()=>{filter=$('handoffs').classList.contains('has-news')?'grouped':'all';select('events')}
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)clearTimeout(poll)
    else{render();refresh()}
  })
  try{scene=makeScene($('office'),cards.map(c=>c.btn),id=>select(id?'seat':null,id),staff,cfg.sign,cards.map(c=>c.plate))}
  catch(error){
    document.body.classList.add('ready','no-webgl')
    for(const c of cards)c.btn.prepend(create('small','fallback-post',deskPost(c.m)))
    $('tour').hidden=true
    document.querySelector('main').append(create('div','fallback',tr('浏览器未启用 WebGL 2，当前显示团队列表。','WebGL 2 is unavailable. Showing the team list.')))
  }
  if(scene){
    const scope=room||'office'
    function applyLook(id){
      scene.style(id)
      if(selected?.type==='court'&&profile(id).room!=='court')select(null)
      else if(selected)drawPanel()
    }
    applyLook(readLook(scope))
    const matchSky=()=>{
      const value=outside()
      const next=value?.day??true
      if(light!==next)$('light').click()
    }
    window.addEventListener('studio-weather',matchSky)
    matchSky()
    let menu
    function options(){
      if(!menu)return
      menu.replaceChildren()
      for(const [id,[name]] of Object.entries(looks))menu.add(new Option(name,id))
      for(const {data,enabled} of packs)menu.add(new Option((enabled?tr('停用动画 · ','Disable motion · '):tr('启用动画 · ','Enable motion · '))+data.name,'motion:'+data.id))
      
      menu.value=readLook(scope)
    }
    window.addEventListener('storage',e=>{
      if(e.key===null||e.key===motionKey){
        reloadMotions();options();signature=''
        if(selected)drawPanel()
      }
      if(e.key===null||e.key.startsWith(skinKey)||[scope,'home'].some(k=>e.key==='acp.look/'+k)){
        reloadSkins();options();applyLook(readLook(scope))
      }
    })
    if(room){
      window.addEventListener('message',e=>{
        if(e.origin!==location.origin||e.source!==parent||typeof e.data?.look!=='string')return
        reloadSkins()
        if(validLook(e.data.look))applyLook(e.data.look)
      })
    }else{
      menu=create('select','look')
      menu.setAttribute('aria-label',tr('场景风格','Office style'))
      options()
      menu.onchange=()=>{
        if(menu.value.startsWith('motion:')){
          const pack=packs.find(p=>p.data.id===menu.value.slice(7))
          if(pack)try{changeMotion(pack.data.id,!pack.enabled)}catch(e){alert(e.message)}
          options();signature='';if(selected)drawPanel();return
        }
        if(menu.value!=='import'){saveLook(scope,menu.value);applyLook(menu.value);return}
        menu.value=readLook(scope)
        const file=document.createElement('input')
        file.type='file';file.accept='.json'
        file.onchange=async()=>{
          const f=file.files[0]
          if(!f)return
          try{
            const id=await importSkin(f)
            if(!id)return
            if(id.motion){options();signature='';if(selected)drawPanel();return}
            saveLook(scope,id);options();applyLook(id)
          }catch(e){alert(e.message)}
        }
        file.click()
      }
      $('light').before(menu)
      
    }
  }
  mountDemo(cfg, event=>{
    if(event?.intro){
      if(playing||selected||document.hidden)return
      pending=[]
      deliver(event,true)
      return
    }
    pending=[]
    if(selected)select(null)
    refresh()
    if(scene&&event)deliver(event,true)
    else select('project')
  })
  refresh()
  setInterval(()=>{if(!document.hidden&&!demo)render()},500)
}
