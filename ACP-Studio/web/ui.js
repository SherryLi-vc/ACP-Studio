import {directory,workspace} from './workspace.js'
import {desk,inventory} from './dispatch.js'
import {coordinate} from './coordination.js'
import {weatherControl} from './room/outlook.js'
import {icon} from './icons.js'
import {stateIcon} from './room/identity.js'
for(const mark of document.querySelectorAll('.legend [data-mark]'))
  mark.insertAdjacentHTML('afterbegin',stateIcon(mark.dataset.mark))
weatherControl(document.getElementById('looks'))
const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const releaseVersion=document.querySelector('meta[name="acp-version"]').content
let releaseBuild=''
function mismatch(){
  const warning='工作室版本已变化，请刷新页面后继续。'
  $('connection').textContent=warning
  $('connection').hidden=false
  throw Error(warning)
}
let codexOnly=false,codexProject=''
let verifierId='',runnerId='',siteId='',profileId='',parallel=2,v5Roster=''
let session=location.hash.slice(1)||localStorage.acpSession||'',id='',current=null,polling=false,alarm
if(location.hash){history.replaceState({},'',location.pathname);localStorage.acpSession=session}
function notify(s){
  if($('dialog').open){let el=$('error');if(!el){el=document.createElement('p');el.setAttribute('role','alert');el.className='err';el.id='error';$('content').append(el)}el.textContent=s;el.scrollIntoView({block:'nearest'});return}
  $('toast').textContent=s;$('toast').hidden=false;clearTimeout(alarm);alarm=setTimeout(()=>$('toast').hidden=true,4100)
}
async function api(path,post,blob=false){
  const r=await fetch(path,{method:post?'POST':'GET',body:post?JSON.stringify(post):undefined,
      headers:{'X-ACP':path==='/pair'?'local':session,'Content-Type':'application/json',
        ...(releaseBuild?{'X-ACP-Build':releaseBuild}:{})},cache:'no-store'})
  if(r.headers.get('X-ACP-Version')!==releaseVersion||
      (releaseBuild&&r.headers.get('X-ACP-Build')!==releaseBuild))mismatch()
  if(!r.ok){const v=await r.json();const e=Error(v.error||'服务不可用');e.code=r.status;throw e}
  return blob?await r.blob():await r.json()
}
function modal(html){
  $('content').innerHTML=html
  if(!$('dialog').open)$('dialog').showModal()
  $('dialog').scrollTop=0
  $('dialog').setAttribute('aria-label',$('content').querySelector('h2')?.textContent||'工作室')
}
function bind(id,fn){
  $(id).onclick=async e=>{
    const el=e.currentTarget;el.disabled=true;el.setAttribute('aria-busy','true')
    try{await fn()}catch(err){notify(err.message)}finally{el.disabled=false;el.removeAttribute('aria-busy')}
  }
}
$('close').onclick=()=>$('dialog').close()
import {skinMenu} from './skins.js'
const lookLabel=skinMenu({scope:()=>id,modal,notify})
function download(name,data){
  const link=document.createElement('a');link.href=URL.createObjectURL(data);link.download=name
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),8000)
}
const button=(name,label,cl='primary wide')=>'<button type="button" class="'+cl+'" id="'+name+'">'+label+'</button>'
const field=(k,title,v='',n=0,limit=100)=>'<label>'+title+(n?'<textarea id="'+k+'" maxlength="'+limit+'" rows="'+n+'">'+esc(v)+'</textarea>':'<input id="'+k+'" maxlength="'+limit+'" value="'+esc(v)+'">')+'</label>'
const input=k=>$(k).value.trim()
function form(parent,mode='quick',drafts={},prior=null){
  const request=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
  const quick=mode==='quick',site=mode==='site'
  parent.innerHTML='<h2>新建项目</h2>'+
   (prior?'<div class="note">上阶段 · '+esc(prior.name)+' · v'+prior.version+'<br>只关联已接收候选。请另定目标、分工与素材。</div>':'<div class="switch">'+button('q','清单应用',quick?'on':'')+button('s','协作建站',site?'on':'')+button('c','自定义',mode==='custom'?'on':'')+'</div>')+
   field('nm','项目名称',quick?'周末出行清单':site?'山间陶艺工作室':'',0,32)+
   field('goal',quick?'用途说明':site?'首页介绍':'用户最后要能做什么',quick?'出门前，确认每件东西都带齐了。':site?'每周六下午，我们在工作室教手捏陶。第一次来，也能做一只自己喜欢的杯子。':'',site?4:2,600)+
   (site?'<div class="note">先写介绍、做样式。你检查两份文件后，第三个程序会把它们拼成网页。网页可切换深浅色。</div>':quick?field('items','要带什么？每行写一项','准备身份证件\n给相机充电\n下载离线地图',3,1500):
   field('origin','用户原话 · 与目标相同时可留空','',2,600)+
   field('yes','怎样才算完成','',2,360)+field('no','哪些情况必须拒绝','',2,360)+
   '<label>每项验收要求<select id="assurance"><option value="review">缺少值比对时，必须记录正反例实测</option><option value="strict">每项须有比对规则或明确的验收约定</option></select></label>'+
   '<h3>开发分工</h3><p class="tiny">每次安排 1 到 8 项工作，每项最多领取三次。要等多项工作完成时，用逗号分开目录名。同一个人按顺序做。</p><div id="seats"></div>'+button('addseat',icon('plus')+'增加分工','text'))+
   (!quick&&!site&&runnerId?'<label><input id="auto" type="checkbox"> 允许本机执行器自动领取可用任务</label><p class="tiny">执行器摘要 '+runnerId.slice(0,16)+' · 最多同时 '+parallel+' 席</p>':'')+
   '<p class="tiny">'+(quick||site?'在这台电脑上生成网页，无需登录。':runnerId?'勾选将启动已配置的本机程序，请先确认权限及用量。':'生成任务卡后接入你的 Agent。不会自动调用付费模型。')+'</p>'+
   button('go',(site?'开始合作建站':quick?'生成清单应用':'创建项目和任务')+icon('arrow'))
  if(!quick&&!site){
    function seat(name='',folder='',task='',deps='',actor=''){
      if($('seats').children.length>=8)return notify('本阶段已有八项分工。接收候选后可开下一阶段。')
      const el=document.createElement('div');el.className='step'
      el.innerHTML='<div class="split"><label>岗位名称<input maxlength="16" value="'+esc(name)+'"></label><label>英文目录<input maxlength="24" value="'+esc(folder)+'"></label></div><label>任务说明<input maxlength="100" value="'+esc(task)+'"></label><label>先等谁完成？填对方的目录名，可留空<input value="'+esc(deps)+'"></label><label>执行人代号 · 默认与目录相同<input maxlength="48" value="'+esc(actor)+'"></label><button class="text">移除</button>'
      el.querySelector('button').onclick=()=>el.remove()
      $('seats').append(el)
    }
    if(drafts.custom)drafts.custom.roles.forEach(row=>seat(...row))
    else{seat('核心开发','core');seat('工程接入','app','','core')}
    bind('addseat',()=>seat())
  }
  const tabs=prior?{}:{q:'quick',s:'site',c:'custom'}
  for(const [name,val] of Object.entries(drafts[mode]?.fields||{}))if($(name))$(name).value=val
  for(const [key,target] of Object.entries(tabs)){
    $(key).setAttribute('aria-pressed',String(mode===target))
    $(key).onclick=()=>{
      if(mode===target)return
      const fields=Object.fromEntries(Array.from(parent.querySelectorAll('input[id]:not([type=checkbox]), textarea[id],select[id]'),el=>[el.id,el.value]))
      const roles=Array.from(parent.querySelectorAll('.step'),step=>Array.from(step.querySelectorAll('input'),el=>el.value))
      drafts[mode]={fields,roles}
      form(parent,target,drafts)
      $(key).focus({preventScroll:true})
    }
  }
  bind('go',async()=>{
    const fields=[['nm','请填写项目名称。'],['goal',site?'请写一段首页介绍。':'请说说这个项目要做什么。']]
    if(quick)fields.push(['items','请至少写一件要带的东西。'])
    for(const [key,message] of fields){
      if(input(key))continue
      const control=$(key)
      if(control.hasAttribute('aria-invalid')){
        control.focus()
        return
      }
      $('error')?.remove()
      const error=document.createElement('span')
      error.id=key+'Error';error.className='err';error.setAttribute('role','alert')
      error.textContent=message
      control.parentElement.after(error)
      control.setAttribute('aria-invalid','true')
      control.setAttribute('aria-describedby',error.id)
      control.addEventListener('input',()=>{
        error.remove()
        control.removeAttribute('aria-invalid')
        control.removeAttribute('aria-describedby')
      },{once:true})
      control.focus()
      return
    }
    const body={action:'create',request,name:input('nm'),goal:input('goal'),mode}
    if(site)body.preset='site'
    else if(quick)body.items=input('items').split('\n')
    else{
      if($('auto')?.checked)body.runner=runnerId
      if(verifierId)body.verifier=verifierId
      body.prepare=true
      if(input('origin'))body.origin=input('origin')
      body.assurance=input('assurance')
      if(prior)body.prior={id:prior.id,version:prior.version,candidate:prior.candidate}
      body.accept=input('yes');body.avoid=input('no')
      body.tasks=Array.from($('seats').children,el=>{
        const [name,id,task,deps,actor]=Array.from(el.querySelectorAll('input'),x=>x.value.trim())
        return {name,id,scope:id,task,assignee:actor||id,deps:deps.split(/[\s,，]+/).filter(Boolean)}
      })
    }
    const since=Date.now()
    const r=await api('/command',body)
    $('dialog').close();await list(r.id,since)
  })
}
function begin(){
  modal('')
  form($('content'))
  $('dialog').setAttribute('aria-label','新建项目')
  $('q').focus({preventScroll:true})
}
$('create').onclick=$('start').onclick=begin
$('preview').onclick=()=>select('demo')
$('brand').onclick=()=>select('home')
function expand(on){
  document.body.classList.toggle('expanded',on)
  $('expand').innerHTML=on?icon('compact')+'收起视图':icon('expand')+'展开视图'
  $('expand').setAttribute('aria-pressed',String(on))
}
$('expand').onclick=()=>expand(!document.body.classList.contains('expanded'))
const showInventory=()=>inventory({api,modal,esc})
$('guide').onclick=()=>{
  modal('<h2>使用指南</h2><p class="tiny" id="release">ACP Studio '+esc(releaseVersion)+' · 构建 '+esc(releaseBuild.slice(0,12))+'</p>'+
    '<h3>第一次来，先试做一张清单</h3><p>点「新建项目」，选「清单应用」，每行写一件事。生成后解压下载的文件，打开 index.html，试试勾选、刷新和提交空白项。最后记下试用结果。</p>'+
    '<h3>看看谁在等你</h3><p>点工位查看成员在做什么、消息从哪里来、何时更新。演示里的人和任务都是模拟的。真实项目没收到消息时会显示「未知」。</p>'+
    '<details><summary>一起做网页，或接入自己的 AI</summary><p>「协作建站」用三个本地程序做网页。你检查好内容和样式后，第三个程序才会拼出首页。</p><p>用自己的 AI 时，选「自定义」。写清目标、怎么检查、哪些结果不能通过、每个人用哪个文件夹和要等谁。下载各自的接入卡，用 agent.py 领取任务、提交文件。</p></details>'+
    '<details><summary>换办公室、人物和天气</summary><p>首页点画面下方的箭头切换场景，点名字看全部。项目里点顶部调色板。自制场景和动作见 SKIN.md 和 MOTION.md。动作会在这个浏览器里的所有项目生效，点包名可停用，换设备需要重新导入。点成员可尝试动作。固定人物的方法见 README.md 中的 cast.py。</p><p>天气可以选城市或使用大致位置，每 15 分钟更新一次。点击「关闭并清除」恢复默认窗景。</p></details>'+
    '<details><summary>模型和记录从哪里来？</summary><p>「预设」是项目里填的名字。实际型号由执行工具上报。领任务、交文件和核实型号是三件事。办公室按记录播放派单、交接和汇报。</p><p>默认由本机程序管理。用 --codex current 可连接当前获准的 Codex 会话。</p>'+button('inventory','查看这台电脑上的模型','wide')+'</details>'+
    '<details><summary>保护项目和接入卡</summary><p>只在可信的电脑上运行。拿到接入卡的人能使用对应岗位的权限，别分享或上传。由你在命令行指定执行程序。暂停后工作室不再接收旧结果，外部程序是否停下仍要单独检查。</p></details>')
  bind('inventory',showInventory)
}
let coverId='',coverReady=false,coverRequest=0
window.addEventListener('cover-ready',()=>{coverReady=true;loadCover()})
async function loadCover(){
  if(!coverReady||id!=='home'||!coverId)return
  const seq=++coverRequest
  try{
    const cfg=await api('/api/config?project='+encodeURIComponent(coverId))
    if(id!=='home'||seq!==coverRequest)return
    const agents=cfg.agents.map(({id,name,avatar,role,color,zone})=>({id,name,avatar,role,color,zone}))
    window.dispatchEvent(new CustomEvent('cover-roster',{detail:{lead:cfg.lead,agents}}))
  }catch{/* An unavailable roster must not block project selection. */}
}
async function list(chosen,since=Date.now()){
  const all=await api('/api/projects?recent=1')
  if(all.version!==releaseVersion||all.build!==releaseBuild)mismatch()
  verifierId=all.verifier;runnerId=all.runner;siteId=all.site;profileId=all.profile;parallel=all.parallel
  codexOnly=all.codexOnly;codexProject=all.codexProject
  if(chosen==='home'&&(codexProject||profileId))chosen=codexProject||profileId
  const names=new Map()
  for(const p of all.projects)names.set(p.name,(names.get(p.name)||0)+1)
  for(const p of all.projects)if(names.get(p.name)>1)p.name+=' · '+p.id.slice(-5)
  const options=[{id:'home',name:'打开项目'},{id:'directory',name:'全部项目 · 搜索与整理'},...all.projects,{id:'demo',name:'协作演示'}]
  if(all.observer)options.push({id:'observed',name:codexOnly?'Codex 研发实况':'外部运行实况'})
  if(all.observerOnly){
    chosen='observed'
    options.splice(1,options.length-2)
    $('create').hidden=true
    $('projects').disabled=true
  }
  if(all.v5)options.push({id:'v5',name:'V5 调度队列'})
  const sources=options.filter(p=>!['home','demo','directory'].includes(p.id))
  if(sources.length===1)coverId=sources[0].id
  $('projects').replaceChildren(...options.map(p=>new Option(p.name,p.id)))
  document.body.classList.toggle('empty',options.length===3)
  if(!options.some(x=>x.id===chosen)&&chosen!=='home'){
    const selected=await api('/api/project?project='+encodeURIComponent(chosen))
    $('projects').add(new Option(selected.name+' · '+selected.id.slice(-5),selected.id))
  }
  await select(chosen,since)
}
window.addEventListener('message',e=>{
  if(e.source!==$('room').contentWindow||e.origin!==location.origin)return
  const n=e.data?.seats
  if(Number.isInteger(n)&&n>0&&n<=15){
    // A phone can scroll the full page. Keep a touch target and a line of copy in every row.
    document.documentElement.style.setProperty('--team-min',Math.max(584,348+Math.ceil((n+1)/2)*82)+'px')
  }
})
function roomURL(pid,since=Date.now()){
  return '/room/index.html?project='+encodeURIComponent(pid)+'&since='+since
}
async function select(pid,since=Date.now()){
  const previousId=id
  id=pid;current=null;$('projects').value=pid
  lookLabel()
  if(pid==='home'){
    if(previousId&&previousId!=='home'&&previousId!=='demo')coverId=previousId
    loadCover()
  }
  $('projects').options[0].text=pid==='home'?'打开项目':'返回首页'
  document.body.toggleAttribute('data-home',pid==='home')
  document.body.classList.toggle('demo',pid==='demo')
  expand(false)
  $('room').src=pid==='home'?'about:blank':roomURL(pid,since)
  $('panel').innerHTML='';$('panel').scrollTop=0
  window.scrollTo(0,0)
  if(pid==='home')return
  if(pid==='v5'){
    v5Roster=''
    $('title').textContent='V5 调度队列';$('tag').textContent='只读'
    $('hint').textContent=codexProject==='v5'?'主控来自 Codex 会话 · 开发席仅有队列信号':'仅队列状态 · 模型忙闲未知'
    await v5();return
  }
  if(pid==='demo'||pid==='observed'){
    $('title').textContent=pid==='demo'?'协作办公室':codexOnly?'Codex 研发实况':'外部运行实况'
    $('tag').textContent=pid==='demo'?'演示数据':'只读'
    $('tag').className='tag sand'
    $('hint').textContent=pid==='demo'?'演示数据 · 点击工位查看任务':'只读观察 · 不参与本机调度'
    if(codexOnly&&pid==='observed'){
      $('hint').textContent='本机会话 · 只读'
      $('panel').innerHTML='<h2>Codex 当前会话</h2><p>工位跟随这一会话的开始、活动和结束记录。点人物可核对采样时间和最近活动。接入团队项目后，派单、交接和汇报随调度自动播放。</p>'
    }else if(pid==='observed')$('panel').innerHTML='<h2>运行信号</h2><p>点击成员核对采样时间和任务，打开交接面板查看往返。外部观察数据不作为项目验收证据。</p>'
  }else await refresh(true)
}
let reading=false
async function v5(){
  if(reading)return
  reading=true
  try{
    const v=await api('/api/v5')
    if(id!=='v5')return
    const roster=JSON.stringify(Object.keys(v.by))
    if(v5Roster&&roster!==v5Roster)$('room').src=roomURL('v5')
    v5Roster=roster
    const terms={queued:'排队',waiting:'等待条件',running:'队列标为运行',blocked:'挂起',review:'待复核',integrated:'已集成',other:'其他状态'}
    const cards=Object.entries(v.by).map(([seat,s])=>'<section class="task"><h3>'+esc(seat)+'</h3><p>累计尝试 '+s.attempts+' 次</p>'+Object.entries(terms).filter(([k])=>s[k]).map(([k,label])=>'<div class="line">'+label+'<span class="grow"></span>'+s[k]+'</div>').join('')+'</section>').join('')
    $('panel').innerHTML='<h2>'+(v.active?'允许调度':'已暂停')+'</h2><p>轮次 '+esc(v.epoch)+' · '+new Date(v.at).toLocaleTimeString()+' 读取</p><div class="note">这里只能看到队列。没有进程心跳，无法确认模型是否在工作。</div><h3>纠偏通知</h3><p>待确认 '+(v.inbox.OPEN||0)+' 件，待关闭 '+(v.inbox.ACK||0)+' 件</p>'+(cards||'<p>该项目还没有调度记录。</p>')
  }catch{if(id==='v5')$('panel').innerHTML='<h2>状态未知</h2><p>暂时读不到指定队列，正在重试。</p>'}
  finally{reading=false}
}
function browse(){
  $('projects').value=id
  return directory({modal,api,bind,notify,go:async entry=>{
    $('dialog').close()
    if(!Array.from($('projects').options).some(o=>o.value===entry.id))
      $('projects').add(new Option(entry.name+' · '+entry.id.slice(-5),entry.id))
    await select(entry.id)
  }})
}
$('projects').onchange=()=>($('projects').value==='directory'?browse():select($('projects').value)).catch(e=>notify(e.message))
window.addEventListener('keydown',e=>{
  if(!$('projects').disabled&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('dialog').open){
    e.preventDefault();browse().catch(err=>notify(err.message))
  }
})
function cmd(p,action,extra={},blob=false){
  return api('/command',{project:p.id,rev:p.rev,action,...extra},blob)
}
async function change(p,act,extra={}){
  const latest=current&&current.id===p.id&&current.version===p.version&&['return'].includes(act)?current:p
  const res=await cmd(latest,act,extra)
  $('dialog').close();await refresh(true)
  return res
}
const names={active:'开发中',paused:'已暂停',review:'待试用',recorded:'外部试用快照',accepted:'已接收',archived:'已终止'}
function state(t){
  if(t.remote&&t.state==='CLAIMED')return t.facts.claimed?'已接单':t.facts.assigned?'待接单':t.remote.issue?'待派出':'待发送'
  return t.state==='READY'?(!t.remaining?'达到上限':t.ready?'可领取':'等待条件'):
    ({UNKNOWN:'信号中断',CLAIMED:'已领取',RUNNING:'执行中',BLOCKED:'待处理',SUBMITTED:'待核对',ACCEPTED:'已核对'})[t.state]
}
function row(t,i,automatic){
  const ok=t.state==='ACCEPTED'
  return '<div class="task"><div class="line"><b class="num '+(ok?'ok':'')+'">'+(ok?icon('check'):i+1)+'</b><h3>'+esc(t.name)+'</h3><span class="grow"></span><span class="badge '+(ok?'':'amber')+'">'+state(t)+'</span></div>'+
    '<p>'+esc(t.task)+'</p><div class="tiny">'+(t.assignment?esc(t.assignment.model)+' · ':'')+esc(t.business)+' · '+esc(t.state==='READY'&&!t.ready?t.gate:t.fix&&t.fix.state!=='CLOSED'?'返修 · '+t.fix.reason:t.reason||(t.deps.length?'依赖 '+t.deps.join('、')+' · ':'')+t.level)+'</div><div class="line">'+
    button('t'+i,t.result?'查看交付':t.state==='BLOCKED'?'查看原因':automatic?'任务详情':'任务与接入','')+(t.turn?button('play'+i,icon('play')+'回放','text'):'')+'</div></div>'
}
function render(p){
  if(p.dispatch||p.detached)for(const t of p.tasks){
    if(t.state!=='READY')continue
    t.ready=false
    t.gate=p.detached?'等待原调度器重新接入':p.dispatch.gates[t.id]||(!p.dispatch.active?'等主控授权调度':'等待调度复核')
  }
  const n=p.tasks.filter(t=>t.state==='ACCEPTED').length
  $('title').textContent=p.name;$('tag').textContent='v'+p.version+' · '+names[p.phase]
  $('tag').className='tag';$('hint').textContent=p.id===codexProject?'主控来自 Codex 会话 · 交接跟随调度记录':p.runner===siteId?'本机程序 · 点击工位查看交付状态':p.mode==='quick'?'本机程序生成 · 不调用模型':'任务席显示接入端信号 · 模型和用量未核实'
  const panel=$('panel'),y=panel.scrollTop,focused=panel.contains(document.activeElement)?document.activeElement.id:''
  const needsBrief=p.preparing||p.pendingCriteria.length>0
  const canEnable=!p.backend&&!p.dispatch&&!p.detached&&!needsBrief&&p.phase==='active'&&runnerId&&p.id===profileId&&!p.runner&&!p.total&&p.phase==='active'&&p.tasks.every(t=>!t.bound)
  const summary=p.backend&&!p.candidate?'':p.candidate?'<div class="note"><b>'+(p.backend?'历史候选 · '+new Date(Math.max(...p.tasks.map(t=>t.release?.at||t.result.at))).toLocaleString():p.review?'已记录人工试用':'文件已打包')+'</b><p>'+(p.backend?(p.review?.asOf?'试用快照 · '+new Date(p.review.asOf).toLocaleString()+' · 核对修订 '+p.review.checkRevision+' · 来源策略 '+esc(p.review.policy.slice(0,12))+' · 无发布授权。使用前须在执行平台重新核准。':'可离线核查。记录试用前后将复核外部证据，仅保存历史快照。'):p.review?'仅本机人工记录，未自动发布。':p.runner===siteId?'下载并解压，打开 page/index.html 试用。':'构建结果一致。请下载后实际试用。')+'</p></div>'+button('download',icon('download')+'下载试用版 ZIP')+
     (p.review?'':'<div class="separator"></div>'+button('accept',p.backend?'复核并记录试用快照':'记录试用结果','wide')):p.phase==='paused'?'<div class="note">已暂停。原来的任务不能再提交，请确认外部进程已经停止。</div>':p.dispatch||p.detached?'<div class="note">'+(p.detached?'请用原模型池和执行器重新接入。':p.dispatch.active?'按依赖和可用通道补位，交付核对后开放下游。':'按任务书核对能力和路由，实测通过后可授权。')+'</div>':p.runner?'<div class="note">'+([runnerId,siteId].includes(p.runner)?'先检查已交的文件。确认后，下一步才会开始。':'原执行器未连接，请用同一版本重新启动。')+'</div>':p.mode==='custom'?'<div class="note">点「任务与接入」下载接入卡。你核对交付后，下一席才能领取。</div>':''
  const custom=p.mode==='custom'&&p.runner!==siteId
  const alert=p.tasks.find(t=>!t.remaining&&['BLOCKED','READY'].includes(t.state))
  const plan=custom?button('plan','协作与决策<span class="badge">'+(p.requests.length?p.requests.length+' 待回应':Object.keys(p.decisions).length+' 条约定')+'</span>'+icon('arrow'),'wide'):''
  const ended=p.phase==='archived'
  const workspaceButtons=custom?'<div class="actions">'+button('book',needsBrief?'确认任务书':'任务书',needsBrief?'primary':'')+button('threads','项目会话'+(p.pendingMessages?' · '+p.pendingMessages+' 未读':''),'')+'</div>':''
  const info=needsBrief&&p.phase==='active'?'<div class="note">待确认 '+(p.pendingCriteria.length||p.tasks.length)+' 项。先到「协作与决策」补齐规则，再逐项核对正例和反例。</div>':summary
  const obligations=p.tasks.flatMap(t=>Object.values(t.requirements||{}))
  const coverage=obligations.length?' · '+obligations.filter(r=>r.covered).length+' / '+obligations.length+' 项要求已关联方法':''
  const scope=p.assurance?'<p class="tiny">'+(p.assurance==='strict'?'逐项验证':'允许人工复核')+' · '+p.tasks.filter(t=>['comparison','probe'].includes(t.facts.coverage)).length+' / '+p.tasks.length+' 席已配置比对或入口验证'+coverage+'</p>':custom?'<p class="tiny">旧版任务书 · 未强制逐项确认与实测记录</p>':''
  panel.innerHTML='<div class="line"><h2>项目进展</h2><span class="grow"></span>'+button('proof',icon('proof')+'证据','text')+'</div><p>'+esc(p.goal)+'</p><div class="line"><b>已检查的任务</b><span class="grow"></span>'+n+' / '+p.tasks.length+'</div><div class="progress"><div style="width:'+n/p.tasks.length*100+'%"></div></div>'+scope+workspaceButtons+plan+(ended?'<p>计划已终止，记录仅供查阅。</p>':info)+
   (!ended&&alert?'<div class="note fail">'+esc(alert.name)+' 已达上限。请复盘后终止原计划，另立分工。</div>':'')+
   (p.phase==='accepted'&&!p.backend?button('nextStage','开启下一阶段','wide'):'')+
   (p.backend?'<section class="backend"><div class="line"><b>'+esc(p.backend.name)+'</b><span class="grow"></span>'+esc(!p.backend.online?'等待连接':p.backend.active?'已授权':'仅观察')+'</div>'+
     (p.backend.target?'<p>'+esc(p.backend.target)+' · '+p.backend.available.length+' / '+p.backend.total+' 席已登记可派</p>':'')+
     (!p.backend.conditional&&p.tasks.some(t=>t.deps.length)?'<p role="status">当前连接不能原子核对前置结果。有依赖的任务保留在本机，不会外发。独立任务仍可按授权派发。</p>':'')+
     (p.backend.stopping?'<p role="status">外部任务正在停止，等待撤销与对账。暂停仅阻止新请求。</p>':'')+
     (p.backend.error?'<p role="status">'+esc(p.backend.error)+'</p>':'')+
     (p.backend.ticket?button('backendInfo',p.backend.active?'查看外部运行':'核对执行范围','wide'):'')+'</section>':'')+
   (p.detached?'<div class="note">持续调度未连接，请使用原配置重新接入。</div>':'')+
   (p.dispatch?button('openDispatch','调度与方向复核 · '+(p.dispatch.alert?'需核实':p.dispatch.testing?'实测中':p.phase!=='active'?'停止派单':p.dispatch.active?'值守中':'待授权'),'wide')+
      (p.dispatch.alert?'<p>'+esc(p.dispatch.alert)+'</p>':''):'')+
   (canEnable?button('enable','使用本机执行器'):'')+
   (ended?'':'<div class="actions">'+button('revise',icon('pencil')+'变更目标','')+(!p.candidate?button('pause',p.phase==='paused'?icon('play')+'恢复':icon('pause')+'暂停',''):'')+'</div>')+
   p.tasks.map((t,i)=>row(t,i,p.backend||p.dispatch||p.runner||p.mode==='quick')).join('')+'<br><h3>最近协作</h3>'+p.events.slice(0,6).map(e=>'<div class="event"><time>'+new Date(e.at).toTimeString().slice(0,5)+'</time><div>'+esc(e.text)+'</div></div>').join('')
  panel.scrollTop=y
  if(focused)$(focused)?.focus({preventScroll:true})
  p.tasks.forEach((t,i)=>{
    bind('t'+i,()=>inspect(p,t))
    if(t.turn)bind('play'+i,()=>$('room').contentWindow.postMessage({ref:'V'+p.version+'-'+t.id+'-'+t.turn},location.origin))
  })
  if(custom){
    const show=mode=>workspace(p,{modal,cmd,bind,refresh,field,notify},mode)
    bind('book',()=>show('brief'))
    bind('threads',()=>show('rooms'))
  }
  if(custom)bind('plan',()=>coordinate(p,{$,esc,field,button,bind,modal,input,cmd,change,icon}))
  if($('nextStage'))bind('nextStage',()=>{modal('');form($('content'),'custom',{},p)})
  if(p.backend?.ticket)bind('backendInfo',()=>{
    const b=p.backend,ready=!b.active&&b.online&&b.available.length&&!needsBrief&&p.phase==='active'
    modal('<h2>'+esc(b.name)+' · 外部执行</h2><p>'+esc(b.target)+'</p><p>'+esc(b.watch)+'</p>'+
      '<h3>获准的接收方</h3><p>名称来自配置，无法证明实际模型身份或用量。</p>'+
      b.routes.map(r=>'<p><b>'+esc(r.id)+' · '+esc(r.model)+'</b><br>'+esc(r.actor)+'<br>可接收 '+esc(r.tasks.join('、'))+'</p>').join('')+
      p.tasks.map(t=>'<div class="note"><b>'+esc(t.name)+'</b><p>'+esc(t.remote?t.level:t.result?'已收件 · '+(t.facts.claimed?'已见接单记录':'接单未获证实'):b.gates[t.id]||'可派出')+'</p>'+
        (t.result?.external?'<p>'+(!b.online?'当前离线':b.lastCheck?.[t.id]?.seal===t.seal?'上次复核一致 · '+new Date(b.lastCheck[t.id].at).toLocaleTimeString():'当前有效性待核')+'</p>':'')+
        (t.remote||t.result?.external?'<p>工单 '+esc((t.remote||t.result.external).issue||'未分配')+'<br>运行 '+esc((t.remote||t.result.external).run||'待确认')+'</p>':'')+'</div>').join('')+
      '<p>外部后端负责排队和重试。每项放行前仍须核对当前交付。停止时先暂停项目，再核对远端是否已停。</p>'+
      '<details><summary>执行策略摘要与事件游标</summary><pre>'+esc(b.policy)+'\n'+esc(b.cursor)+'</pre></details>'+
      (ready?'<label><input type="checkbox" id="remoteOK"> 已核对授权、费用和接收方，同意发送任务书、约定及已通过的上游文件。</label>'+button('startBackend','授权本轮执行','primary'):b.active?'': '<p>请先确认任务书并检查连接。</p>'))
    if(ready)bind('startBackend',()=>change(p,'authorizeBackend',{ticket:b.ticket,approved:$('remoteOK').checked}))
  })
  if(p.dispatch)bind('openDispatch',()=>desk(p,{modal,bind,cmd,esc,button,refresh,inventory:showInventory,latest:()=>current}))
  if(canEnable)bind('enable',()=>{
    modal('<h2>授权本机执行器</h2><p>核实以下程序摘要、数据权限与费用后，将按依赖启动就绪的分工。最多同时 '+parallel+' 席，执行器会收到目标与已核对的上游文件。</p><pre>'+esc(runnerId)+'</pre><label><input type="checkbox" id="approved"> 我已核实，允许本项目使用这份程序</label>'+button('runNow','开始协作'))
    bind('runNow',()=>change(p,'enable',{runner:runnerId,approved:$('approved').checked}))
  })
  if(!ended&&!p.candidate)bind('pause',()=>change(p,p.phase==='paused'?'resume':'pause'))
  if(!ended)bind('revise',()=>{
    modal('<h2>变更项目目标</h2><div class="note">当前版本将保留在历史中。旧卡和未完成的提交会失效，执行次数继续累计。外部旧进程须另行停止。</div>'+
      field('newgoal','新目标',p.goal,3,600)+(p.mode==='quick'?field('newitems','清单事项',p.items.join('\n'),4,1500):
      field('newyes','完成条件',p.accept,2,360)+field('newno','必须拒绝',p.avoid,2,360))+(p.runner?'<label><input id="noRunning" type="checkbox"> 已核实旧进程停止，允许执行新版</label>':'')+button('save','启用 v'+(p.version+1)))
    bind('save',()=>change(p,'revise',{stopped:!!$('noRunning')?.checked,goal:input('newgoal'),...p.mode==='quick'?{items:input('newitems').split('\n')}:{accept:input('newyes'),avoid:input('newno')}}))
  })
  if(p.candidate){
    bind('download',async()=>{
      const blob=await cmd(p,'download',{candidate:p.candidate},true)
      const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
      if(h!==p.candidate)throw Error('候选与当前摘要不符')
      download(p.id+'-v'+p.version+'.zip',blob)
      await refresh(true)
    })
    if(!p.review)bind('accept',()=>{
      modal('<h2>记录试用结果</h2>'+(p.backend?'<p>外部记录仅说明本次核验时观察到的状态。部署或外发前须另行核准。</p>':'')+'<p>先下载当前候选，核实同一版本。这里保存本机人工记录，不能代替独立身份认证。</p><pre>'+p.candidate+'</pre>'+
        field('positive','正常操作 · '+esc(p.accept),'',2,240)+field('negative','反例 · '+esc(p.avoid),'',2,240)+
        '<label><input type="checkbox" id="tried"> 我已试用此候选，正常操作和反例均符合要求</label>'+button('save',p.backend?'记录快照 · 无发布授权':'记录接收'))
      bind('save',()=>change(p,'accept',{candidate:p.candidate,positive:input('positive'),negative:input('negative'),tried:$('tried').checked}))
    })
  }
  bind('proof',async()=>{const a=await api('/api/audit?project='+p.id);modal('<h2>交付证据</h2><div class="note">本机只读复查 · '+(a.issues.length?esc(a.issues.join(' / ')):'未发现状态冲突')+'<br>已核实本机执行回执 '+a.processes+' 份。没有独立供应商证明。</div><p>项目 '+p.id+' · v'+p.version+'<br>执行次数 '+p.total+' / '+p.cap+'，每席最多三次。</p>'+
    '<h3>完成条件</h3><p>'+esc(p.accept)+'</p><h3>必须拒绝</h3><p>'+esc(p.avoid)+'</p><h3>候选 SHA-256</h3><pre>'+esc(p.candidate||'尚未生成')+'</pre>'+
    '<h3>分项证据</h3>'+p.tasks.map(t=>'<b>'+esc(t.name)+'</b>'+facts(t)).join('')+
    '<h3>来源判断</h3><p>'+(p.mode==='quick'?'本机确定性生成，未调用模型。':'接入卡仅证明席位权限。无独立供应商回执时，实际模型与费用未知。')+'</p>'+
    (p.review?'<h3>人工试用</h3><p>'+esc(p.review.positive)+'<br>'+esc(p.review.negative)+'</p>':'')+'<p>文件摘要证明内容一致。下游业务使用、模型来源和独立验收须另行核实。</p>')})
}
function facts(t){
  const f=t.facts
  const pulse=f.at&&Date.now()-f.at>12000?'stale':f.heartbeat
  return '<dl class="impact facts">'+[
    ['工位',f.registered?'已登记':'未登记'],
    ['指派',f.assigned?'外部指派已确认':t.remote?'尚未确认':'无外部指派'],
    ['领取',f.claimed?f.assigned?'有接单记录':'持有租约':f.assigned?'未见接单凭证':f.attempts?'无当前租约':'尚未领取'],
    ['运行编号',f.run||'未见外部运行'],
    ['约定',!t.subscribed.length?'本轮无约定':f.acknowledged?'已确认版本，采纳效果看逐项核查':'未收到版本确认'],
    ['运行快照',({fresh:'近期心跳',stale:'已过期',none:'无当前心跳'})[pulse]+(f.at?' · '+new Date(f.at).toLocaleTimeString():'')+(f.processObserved?' · 有进程记录':'')],
    ['文件',f.submitted?'已收件':'无本轮交付'],
    ['核查',({passed:'已通过登记的比对',failed:'失败或证据不足',unverified:'业务未验证',local:'仅本机人工记录',pending:'待核查'})[f.check]+(f.released?' · 已记录放行':' · 未放行')],
    ['供应商','模型与用量未核实']
  ].map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'
}
async function inspect(p,t){
  const res=t.result,active=p.phase==='active',canGet=!p.backend&&!p.runner&&!p.dispatch&&active&&p.mode==='custom'&&t.state==='READY'&&t.ready&&t.remaining
  const reviews=t.subscribed.filter(k=>p.decisions[k].kind==='manual')
  const manual=p.assurance&&!t.subscribed.length&&['manual','shape'].includes(t.facts.coverage)
  const failed=Object.values(res?.requirements||{}).some(v=>!['PASS','REVIEW'].includes(v.status))||res?.checks.some(c=>c.status!=='PASS')
  const ready=!t.missingFiles?.length&&(!t.direction||t.direction.verdict==='allow')&&!failed&&(!t.probe||t.proof?.status==='PASS')
  const decisions=t.subscribed.map(k=>{
    const d=p.decisions[k],r=res?.requirements?.[k],v=t.reviews?.[k]
    const status=v?'已留本机记录':({PASS:'制品符合',FAIL:'不符',UNKNOWN:'证据不足',REVIEW:'待指定人核对'})[r?.status]||(t.requirements?.[k]?.covered===false?'缺少关联检查':'等待交付')
    return '<div class="note"><b>'+esc(k)+' · v'+d.version+' · '+status+'</b><p>'+esc(d.kind==='forbidKey'?'禁止字段 '+d.value:d.value)+'</p>'+
      '<div class="tiny">负责人 '+esc(d.owner)+' · '+esc(d.scopeReason||d.rationale||'核对规则 '+(t.requirements?.[k]?.rules||[]).join('、'))+'</div>'+
      (v?'<p>'+esc(v.reviewer)+' · '+esc(v.observed.positive)+' / '+esc(v.observed.negative)+'</p>':'')+'</div>'
  }).join('')
  const claims=(t.targets||[]).map(g=>{
    const proof=res?.targetProofs?.find(v=>v.id===g.id)
    const scope=proof?.kind==='shape'?'仅结构，取值未验证':'业务值'
    const mark=proof?scope+' · '+({PASS:'通过',FAIL:'不符',UNKNOWN:'待核'}[proof.status]||'缺证'):'待核'
    return '<p>'+esc(g.id)+' · '+esc(g.basis)+' · '+esc(mark)+' · '+esc(JSON.stringify(g.rule))+'</p>'
  }).join('')
  const checks=claims+(res?.checks||[]).map(c=>'<p>'+esc(c.file)+' · 第 '+c.index+' 项'+(c.status==='PASS'?'通过':c.status==='FAIL'?'不符':'缺少有效证据')+'</p>').join('')
  const probe=t.probe?'<p>实际入口验证 · '+esc(({PASS:'通过',FAIL:'不符',UNKNOWN:'证据不足'})[t.proof?.status]||'待验证')+'</p>'+
      (t.proof?.controls?'<p>已核对样本 '+t.proof.controls.length+' 项'+(t.proof.reason?' · '+esc(t.proof.reason):'')+'</p>':'')+
      (t.proof?.cases?Object.entries(t.proof.cases).map(([k,v])=>'<p>'+({positive:'正例',negative:'反例',changed:'改变输入'})[k]+' · 预期 '+esc(v.expected)+' · 实际 '+esc(v.actual)+'</p>').join(''):'')+
      (t.state==='SUBMITTED'&&active?button('verifyEntry','运行已授权验证器','wide'):''):''
  modal('<h2>'+esc(t.name)+' · '+state(t)+'</h2><p>'+esc(t.task)+'</p><div class="note">'+(p.mode==='quick'?'本机程序':('交付目录 '+esc(t.scope)+'/'))+' · 已执行 '+t.turn+' 次<br>需先完成 '+esc(t.deps.join('、')||'无')+'</div>'+
   (p.assurance?'<p>执行人 '+esc(t.assignee)+' · 资源 '+esc(t.resource)+'</p>'+facts(t)+
     (t.criteria?'<h3>确认过的标准</h3><p>正例 · '+esc(t.criteria.positive)+'<br>反例 · '+esc(t.criteria.negative)+'</p>':'<p>等待确认任务书。</p>')+
     (t.observation?'<h3>本机人工复核</h3><p>'+esc(t.observation.positive)+'<br>'+esc(t.observation.negative)+'</p>':''):'')+
   (decisions?'<h3>本席约定</h3>'+decisions+'<div class="tiny">'+(t.adopted?'已确认本轮约定版本':'尚未确认本轮版本')+'</div>':'')+
   (t.remote?.unresolved?'<p>按以下授权键在外部系统查找待撤销的工单</p><pre>'+esc(t.remote.unresolved)+'</pre>'+field('foundIssue','工单 UUID')+button('locate','核对并补登记撤销'):'')+
   (res&&t.direction?'<div class="note"><b>方向复核 · '+({allow:'符合',hold:'有疑点',pending:'待核对'})[t.direction.verdict]+'</b><p>'+esc(t.direction.reason)+'</p>'+
     (t.direction.verdict==='hold'&&active?field('reviewReason','重新复核依据','',2,180)+button('revisit','授权再复核一次','wide'):'')+'</div>':'')+
   (res&&p.mode==='custom'?'<div class="note'+(ready?'':' fail')+'">'+(t.missingFiles?.length?'<p>缺少必需文件 · '+esc(t.missingFiles.join('、'))+'</p>':'')+(checks||probe?'<b>验收依据</b>'+checks+probe:'业务未独立验证，请实际试用并核对。')+'</div>':'')+
   (t.fix?'<h3>返修记录</h3><p>'+esc(t.fix.reason)+'</p><pre>原文件 '+esc(t.fix.previous)+'</pre><p>'+esc(({OPEN:'等待原席领取',CLAIMED:'已领取返修',RECHECK:'已交回，等待复验',CLOSED:'已关闭 · '+t.fix.evidence})[t.fix.state])+'</p>':'')+
   (res?'<h3>提交记录</h3><p>'+esc(res.origin)+'<br>'+esc(res.test)+'</p><pre>'+esc(res.hash)+(res.process?'\n进程 '+res.process.pid+' · 退出 '+res.process.exit+'\n执行器 '+esc(res.process.adapter):'')+'</pre><div id="files"></div>'+
      (active&&ready&&t.state==='SUBMITTED'?'<p>点开文件名，看看内容和检查结果。确认后，下一步就能使用这些文件。这里不会运行文件里的代码。</p>'+reviews.map((k,i)=>field('reviewer'+i,esc(k)+' · 请填写指定核对人 '+esc(p.decisions[k].reviewer),'',0,48)+field('pos'+i,'正例实测','',2,240)+field('neg'+i,'反例实测','',2,240)).join('')+(manual?'<p>本项缺少值比对或入口验证。请记录实际操作和观察结果，不能代替独立审批。</p>'+field('seenYes','正例实测','',2,240)+field('seenNo','反例实测','',2,240):'')+t.pending.map((f,i)=>field('evidence'+i,'复验 · '+esc(f.reason),'',2,240)).join('')+button('pass','确认文件，允许下一步使用'):'')+
      (p.mode==='custom'&&p.runner!==siteId&&['active','review'].includes(p.phase)?field('reason','纠偏意见 · 只退回受影响的分工','',2,200)+button('reject','退回原席','danger wide'):''):
    canGet?'<h3>连接这个开发席</h3><p>把卡放在已授权的本机目录。仅交给这一席，切勿上传。重新生成后旧卡失效。请在 ACP 目录执行。</p>'+button('grant',t.bound?'重新生成接入卡':'下载接入卡')+'<pre>python3 -B agent.py 卡文件路径 pull\n'+(t.subscribed.length?'python3 -B agent.py 卡文件路径 adopt\n':'')+'python3 -B agent.py 卡文件路径 submit "自测结果和未测项"</pre><p>从任务卡读取目标，只把交付文件放进新建的 output 目录。也可以使用 run 模式连接已批准的本机程序。</p>':
    '<p>'+esc(t.reason||(t.state==='READY'&&!t.ready?t.gate||'正在等前置文件通过核对。':t.state==='RUNNING'?'程序正在执行，完成后会在这里交回文件。':'暂时无法领取，请检查权限、暂停状态和剩余次数。'))+'</p>')+
    (active&&!res&&!['RUNNING','CLAIMED'].includes(t.state)?t.pending.filter(f=>p.version>f.version).map((f,i)=>field('replaceWhy'+i,'新版已替代此要求时，填写依据 · '+esc(f.reason),'',2,240)+button('replaceIssue'+i,'按新目标替代','text')).join(''):'')+
    (t.state==='BLOCKED'&&active&&t.remaining?(t.failures>=2?field('why','本次继续的依据','',2,180):'')+(t.stop?field('stopNote','停机或撤销写权限的证据','',2,240):'')+'<label><input id="stopped" type="checkbox"> 已确认旧进程停止</label>'+button('retry','允许重新领取'):''))
  t.pending.filter(f=>p.version>f.version).forEach((f,i)=>{if($('replaceIssue'+i))bind('replaceIssue'+i,()=>change(p,'supersede',{id:t.id,issue:f.id,reason:input('replaceWhy'+i)}))})
  if($('revisit'))bind('revisit',()=>change(p,'revisit',{id:t.id,seal:t.seal,reason:input('reviewReason'),approved:true}))
  if($('verifyEntry'))bind('verifyEntry',async()=>{
    await change(p,'verify',{id:t.id,seal:t.seal})
    if(current?.id===p.id)await inspect(current,current.tasks.find(item=>item.id===t.id))
  })
  if(canGet)bind('grant',async()=>{
    const card=await change(p,'grant',{id:t.id})
    download(p.id+'-'+t.id+'.json',new Blob([JSON.stringify({...card,port:Number(location.port)})],{type:'application/json'}))
  })
  if($('locate'))bind('locate',()=>change(p,'locateIssue',{id:t.id,issue:input('foundIssue'),approved:true}))
  if($('retry'))bind('retry',()=>change(p,'retry',{id:t.id,stopped:$('stopped').checked,stopEvidence:$('stopNote')?.value,reason:$('why')?.value}))
  if(res){
    const shown=$('files')
    if($('pass'))$('pass').disabled=true
    if($('reject'))$('reject').disabled=true
    const files=await cmd(p,'files',{id:t.id,seal:t.seal})
    if(shown!==$('files')||!$('dialog').open)return
    if($('pass'))$('pass').disabled=false
    if($('reject'))$('reject').disabled=false
    $('files').innerHTML=Object.entries(files).map(([k,v])=>'<details><summary>'+esc(k)+'</summary><pre>'+esc(v)+'</pre></details>').join('')
    if($('pass'))bind('pass',()=>change(p,'approve',{id:t.id,seal:t.seal,reviews:Object.fromEntries(reviews.map((k,i)=>[k,{reviewer:input('reviewer'+i),observed:{positive:input('pos'+i),negative:input('neg'+i)}}])),observation:manual?{positive:input('seenYes'),negative:input('seenNo')}:undefined,evidence:Object.fromEntries(t.pending.map((f,i)=>[f.id,input('evidence'+i)]))}))
    if($('reject'))bind('reject',()=>change(p,'return',{id:t.id,seal:t.seal,reason:input('reason')}))
  }
}
async function refresh(force=false){
  if(!id||['home','demo','observed','v5'].includes(id)||polling&&!force)return
  const target=id
  polling=true
  try{
    const p=await api('/api/project?project='+target)
    if(id!==target||current&&p.rev<current.rev)return
    if(current&&p.tasks.length!==current.tasks.length)$('room').src=roomURL(p.id,current.observedAt||Date.now())
    if(force||!current||current.pendingMessages!==p.pendingMessages||p.rev!==current.rev||JSON.stringify(p.backend)!==JSON.stringify(current.backend)||JSON.stringify(p.dispatch)!==JSON.stringify(current.dispatch)||p.tasks.some((x,i)=>x.state!==current.tasks[i]?.state))render(p)
    current=p
    current.observedAt=Date.now()
    $('online').innerHTML='<i></i>仅本机'
  }catch(e){$('online').textContent='连接中断';if(force)throw e}finally{polling=false}
}
try{
  const release=await api('/api/version')
  if(release.version!==releaseVersion||!/^[0-9a-f]{64}$/.test(release.build))mismatch()
  releaseBuild=release.build
  try{await list('home')}
  catch(e){
    if(e.code!==401)throw e
    session=(await api('/pair',{})).session;localStorage.acpSession=session
    await list('home')
  }
  setInterval(()=>{if(!document.hidden)refresh()},1250)
  setInterval(()=>{if(id==='v5'&&!document.hidden)v5()},3000)
}catch(e){
  $('connection').textContent=e.message;$('connection').hidden=false
  for(const key of ['projects','preview','start'])$(key).disabled=true
}
