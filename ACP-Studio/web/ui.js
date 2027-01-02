import {en,locale,t as translate,switchLanguage,resumeProject} from './room/i18n.js'
import {errorMessage,responseError} from './errors.mjs'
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
if(en){
  document.title=document.title.split(' · ')[0]+' · AI team workspace'
  for(const el of document.querySelectorAll('[data-en]'))el.textContent=el.dataset.en
  for(const el of document.querySelectorAll('[data-en-label]')){
    for(const name of ['aria-label','title'])if(el.hasAttribute(name))el.setAttribute(name,el.dataset.enLabel)
  }
}
const language=$('language')
language.textContent=en?'中文':'EN'
language.lang=en?'zh-CN':'en'
language.title=en?'Switch to Chinese':'切换到英语'
language.setAttribute('aria-label',language.title)
language.onclick=()=>{
  try{switchLanguage(id)}
  catch{notify(translate('请允许浏览器保存语言设置。','Allow browser storage to save your language.'))}
}
const releaseVersion=document.querySelector('meta[name="acp-version"]').content
let releaseBuild=''
function mismatch(){
  const warning=translate('工作室版本已变化，请刷新页面后继续。', 'ACP Studio has changed. Refresh this page to continue.')
  $('connection').textContent=warning
  $('connection').hidden=false
  throw Error(warning)
}
let codexOnly=false,codexProject=''
let verifierId='',runnerId='',siteIds=[],profileId='',parallel=2,v5Roster=''
let session=location.hash.slice(1)||localStorage.acpSession||'',id='',current=null,polling=false,alarm
if(location.hash){history.replaceState({},'',location.pathname);localStorage.acpSession=session}
function notify(s){
  if($('dialog').open){let el=$('error');if(!el){el=document.createElement('p');el.setAttribute('role','alert');el.className='err';el.id='error';$('content').append(el)}el.textContent=s;el.scrollIntoView({block:'nearest'});return}
  $('toast').textContent=s;$('toast').hidden=false;clearTimeout(alarm);alarm=setTimeout(()=>$('toast').hidden=true,4100)
}
async function api(path,post,blob=false){
  let r
  try{
    r=await fetch(path,{method:post?'POST':'GET',body:post?JSON.stringify(post):undefined,
      headers:{'X-ACP-Language':locale,'X-ACP':path==='/pair'?'local':session,'Content-Type':'application/json',
        ...(releaseBuild?{'X-ACP-Build':releaseBuild}:{})},cache:'no-store'})
  }catch{throw errorMessage(null,locale,0)}
  if(r.headers.get('X-ACP-Version')!==releaseVersion||
      (releaseBuild&&r.headers.get('X-ACP-Build')!==releaseBuild))mismatch()
  if(!r.ok)throw await responseError(r,locale)
  return blob?await r.blob():await r.json()
}
function modal(html){
  $('content').innerHTML=html
  if(!$('dialog').open)$('dialog').showModal()
  $('dialog').scrollTop=0
  $('dialog').setAttribute('aria-label',$('content').querySelector('h2')?.textContent||translate('工作室', 'Studio'))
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
  parent.innerHTML=translate('<h2>新建项目</h2>', '<h2>New project</h2>')+
   (prior?translate('<div class="note">上阶段 · ', '<div class="note">Previous stage · ')+esc(prior.name)+' · v'+prior.version+translate('<br>只关联已接收候选。请另定目标、分工与素材。</div>', '<br>Only the accepted build carries over. Set a new goal, team and materials.</div>'):'<div class="switch">'+button('q',translate('清单应用', 'Checklist'),quick?'on':'')+button('s',translate('协作建站', 'Website'),site?'on':'')+button('c',translate('自定义', 'Custom'),mode==='custom'?'on':'')+'</div>')+
   field('nm',translate('项目名称', 'Project name'),quick?translate('周末出行清单', 'Weekend packing list'):site?translate('山间陶艺工作室', 'Weekend Book Club'):'',0,32)+
   field('goal',quick?translate('用途说明', 'Description'):site?translate('首页介绍', 'Home page text'):translate('用户最后要能做什么', 'What should people be able to do?'),quick?translate('出门前，确认每件东西都带齐了。', 'Check that everything is packed before you leave.'):site?translate('每周六下午，我们在工作室教手捏陶。第一次来，也能做一只自己喜欢的杯子。', 'Saturday at 3 pm. Bring a book you just finished.'):'',site?4:2,600)+
   (site?translate('<div class="note">先写介绍、做样式。你检查两份文件后，第三个程序会把它们拼成网页。网页可切换深浅色。</div>', '<div class="note">Two programs prepare the text and styles. Review both files and a third program will build the page with light and dark modes.</div>'):quick?field('items',translate('要带什么？每行写一项', 'Items, one per line'),translate('准备身份证件\n给相机充电\n下载离线地图', 'Pack ID\nCharge the camera\nDownload offline maps'),3,1500):
   field('origin',translate('用户原话 · 与目标相同时可留空', 'Original request · Optional if it matches the goal'),'',2,600)+
   field('yes',translate('怎样才算完成', 'What should pass?'),'',2,360)+field('no',translate('哪些情况必须拒绝', 'What should fail?'),'',2,360)+
   translate('<label>每项验收要求<select id="assurance"><option value="review">缺少值比对时，必须记录正反例实测</option><option value="strict">每项须有比对规则或明确的验收约定</option></select></label>', '<label>Review rules<select id="assurance"><option value="review">Record a passing and a failing example when no value check is available</option><option value="strict">Require a rule or a review agreement for each item</option></select></label>')+
   translate('<h3>开发分工</h3><p class="tiny">每次安排 1 到 8 项工作，每项最多领取三次。要等多项工作完成时，用逗号分开目录名。同一个人按顺序做。</p><div id="seats"></div>', '<h3>Assign tasks</h3><p class="tiny">Add 1–8 tasks, with up to three attempts each. Separate required folders with commas. Each person handles one task at a time.</p><div id="seats"></div>')+button('addseat',icon('plus')+translate('增加分工', 'Add task'),'text'))+
   (!quick&&!site&&runnerId?translate('<label><input id="auto" type="checkbox"> 允许本机执行器自动领取可用任务</label><p class="tiny">执行器摘要 ', '<label><input id="auto" type="checkbox"> Let the local runner claim available tasks</label><p class="tiny">Runner ID ')+runnerId.slice(0,16)+translate(' · 最多同时 ', ' · Up to ')+parallel+translate(' 席</p>', ' at once</p>'):'')+
   '<p class="tiny">'+(quick||site?translate('在这台电脑上生成网页，无需登录。', 'Built on this computer. No sign-in needed.'):runnerId?translate('勾选将启动已配置的本机程序，请先确认权限及用量。', 'This starts a local program. Check its permissions and costs first.'):translate('生成任务卡后接入你的 Agent。不会自动调用付费模型。', 'Connect your agents after creating tasks. No paid model starts automatically.'))+'</p>'+
   button('go',(site?translate('开始合作建站', 'Build website'):quick?translate('生成清单应用', 'Create checklist'):translate('创建项目和任务', 'Create project and tasks'))+icon('arrow'))
  if(!quick&&!site){
    function seat(name='',folder='',task='',deps='',actor=''){
      if($('seats').children.length>=8)return notify(translate('本阶段已有八项分工。接收候选后可开下一阶段。', 'Eight tasks already assigned. Accept a build to start the next stage.'))
      const el=document.createElement('div');el.className='step'
      el.innerHTML=translate('<div class="split"><label>岗位名称<input maxlength="16" value="', '<div class="split"><label>Role<input maxlength="16" value="')+esc(name)+translate('"></label><label>英文目录<input maxlength="24" value="', '"></label><label>Folder (Latin letters)<input maxlength="24" value="')+esc(folder)+translate('"></label></div><label>任务说明<input maxlength="100" value="', '"></label></div><label>Task<input maxlength="100" value="')+esc(task)+translate('"></label><label>先等谁完成？填对方的目录名，可留空<input value="', '"></label><label>Required folders (optional)<input value="')+esc(deps)+translate('"></label><label>执行人代号 · 默认与目录相同<input maxlength="48" value="', '"></label><label>Worker ID · Defaults to the folder name<input maxlength="48" value="')+esc(actor)+translate('"></label><button class="text">移除</button>', '"></label><button class="text">Remove</button>')
      el.querySelector('button').onclick=()=>el.remove()
      $('seats').append(el)
    }
    if(drafts.custom)drafts.custom.roles.forEach(row=>seat(...row))
    else{seat(translate('核心开发', 'Core'),'core');seat(translate('工程接入', 'Integration'),'app','','core')}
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
    const fields=[['nm',translate('请填写项目名称。', 'Enter a project name.')],['goal',site?translate('请写一段首页介绍。', 'Add some text for the home page.'):translate('请说说这个项目要做什么。', 'Describe what this project should do.')]]
    if(quick)fields.push(['items',translate('请至少写一件要带的东西。', 'Enter at least one item.')])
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
    if(site||quick)body.locale=locale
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
  $('dialog').setAttribute('aria-label',translate('新建项目', 'New project'))
  $('q').focus({preventScroll:true})
}
$('create').onclick=$('start').onclick=begin
$('preview').onclick=()=>select('demo')
$('brand').onclick=()=>select('home')
function expand(on){
  document.body.classList.toggle('expanded',on)
  $('expand').innerHTML=on?icon('compact')+translate('收起视图', 'Collapse'):icon('expand')+translate('展开视图', 'Expand')
  $('expand').setAttribute('aria-pressed',String(on))
}
$('expand').onclick=()=>expand(!document.body.classList.contains('expanded'))
const showInventory=()=>inventory({api,modal,esc})
$('guide').onclick=()=>{
  modal(translate('<h2>使用指南</h2><p class="tiny" id="release">ACP Studio ', '<h2>Guide</h2><p class="tiny" id="release">ACP Studio ')+esc(releaseVersion)+translate(' · 构建 ', ' · Build ')+esc(releaseBuild.slice(0,12))+'</p>'+
    translate('<h3>第一次来，先试做一张清单</h3><p>点「新建项目」，选「清单应用」，每行写一件事。生成后解压下载的文件，打开 index.html，试试勾选、刷新和提交空白项。最后记下试用结果。</p>', '<h3>Start with a checklist</h3><p>Choose New project → Checklist and enter one item per line. Download and unzip the result, then open index.html. Try checking an item, refreshing and submitting a blank entry. Record your results.</p>')+
    translate('<h3>看看谁在等你</h3><p>点工位查看成员在做什么、消息从哪里来、何时更新。演示里的人和任务都是模拟的。真实项目没收到消息时会显示「未知」。</p>', '<h3>See who needs you</h3><p>Select a desk to see the task, source and last update. The demo uses simulated workers and tasks. Missing activity in a real project appears as Unknown.</p>')+
    translate('<details><summary>一起做网页，或接入自己的 AI</summary><p>「协作建站」用三个本地程序做网页。你检查好内容和样式后，第三个程序才会拼出首页。</p><p>用自己的 AI 时，选「自定义」。写清目标、怎么检查、哪些结果不能通过、每个人用哪个文件夹和要等谁。下载各自的接入卡，用 agent.py 领取任务、提交文件。</p></details>', '<details><summary>Build a website or connect your AI</summary><p>Website uses three local programs. The third assembles the page after you approve the text and styles.</p><p>Choose Custom for your own agents. Set a goal, examples of what should pass and fail, folders and dependencies. Download an access card for each role. Use agent.py to claim tasks and submit files.</p></details>')+
    translate('<details><summary>换办公室、人物和天气</summary><p>首页点画面下方的箭头切换场景，点名字看全部。项目里点顶部调色板。自制场景和动作见 SKIN.md 和 MOTION.md。动作会在这个浏览器里的所有项目生效，点包名可停用，换设备需要重新导入。点成员可尝试动作。固定人物的方法见 README.md 中的 cast.py。</p><p>天气可以选城市或使用大致位置，每 15 分钟更新一次。点击「关闭并清除」恢复默认窗景。</p></details>', '<details><summary>Office styles, characters and weather</summary><p>Use the arrows below the office or select its name to see all styles. In a project, use the palette. See SKIN.md and MOTION.md for custom designs. Motions apply to every project in this browser. Select a pack to disable it, import again on other devices or select a character to try a motion. See cast.py in README.md to pin characters.</p><p>Choose a city or use your approximate location. Weather updates every 15 minutes. Turn it off and clear the location to restore the default view.</p></details>')+
    translate('<details><summary>模型和记录从哪里来？</summary><p>「预设」是项目里填的名字。实际型号由执行工具上报。领任务、交文件和核实型号是三件事。办公室按记录播放派单、交接和汇报。</p><p>默认由本机程序管理。用 --codex current 可连接当前获准的 Codex 会话。</p>', '<details><summary>Where do model names and activity come from?</summary><p>Presets are names entered in the project. Tools report the actual model. Claiming tasks, submitting files and verifying models are separate steps. The office replays assignments, handoffs and reports from recorded activity.</p><p>A local program manages the office by default. Use --codex current for an authorized Codex session.</p>')+button('inventory',translate('查看这台电脑上的模型', 'Models on this computer'),'wide')+'</details>'+
    translate('<details><summary>保护项目和接入卡</summary><p>只在可信的电脑上运行。拿到接入卡的人能使用对应岗位的权限，别分享或上传。由你在命令行指定执行程序。暂停后工作室不再接收旧结果，外部程序是否停下仍要单独检查。</p></details>', '<details><summary>Protect your project and access cards</summary><p>Use a trusted computer. Anyone with a card can act in that role. Do not share or upload it. Choose runners from the command line. Pausing blocks old submissions, but you must still check that external programs have stopped.</p></details>'))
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
  verifierId=all.verifier;runnerId=all.runner;siteIds=all.sites||[all.site];profileId=all.profile;parallel=all.parallel
  codexOnly=all.codexOnly;codexProject=all.codexProject
  if(chosen==='home'&&(codexProject||profileId))chosen=codexProject||profileId
  const names=new Map()
  for(const p of all.projects)names.set(p.name,(names.get(p.name)||0)+1)
  for(const p of all.projects)if(names.get(p.name)>1)p.name+=' · '+p.id.slice(-5)
  const options=[{id:'home',name:translate('打开项目', 'Open project')},{id:'directory',name:translate('全部项目 · 搜索与整理', 'All projects · Search and organize')},...all.projects,{id:'demo',name:translate('协作演示', 'Team demo')}]
  if(all.observer)options.push({id:'observed',name:codexOnly?translate('Codex 研发实况', 'Live Codex session'):translate('外部运行实况', 'External activity')})
  if(all.observerOnly){
    chosen='observed'
    options.splice(1,options.length-2)
    $('create').hidden=true
    $('projects').disabled=true
  }
  if(all.v5)options.push({id:'v5',name:translate('V5 调度队列', 'V5 queue')})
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
  $('quest').hidden=true
  const previousId=id
  id=pid;current=null;$('projects').value=pid
  lookLabel()
  if(pid==='home'){
    if(previousId&&previousId!=='home'&&previousId!=='demo')coverId=previousId
    loadCover()
  }
  $('projects').options[0].text=pid==='home'?translate('打开项目', 'Open project'):translate('返回首页', 'Back home')
  document.body.toggleAttribute('data-home',pid==='home')
  document.body.classList.toggle('demo',pid==='demo')
  expand(false)
  $('room').src=pid==='home'?'about:blank':roomURL(pid,since)
  $('panel').innerHTML='';$('panel').scrollTop=0
  window.scrollTo(0,0)
  if(pid==='home')return
  if(pid==='v5'){
    v5Roster=''
    $('title').textContent=translate('V5 调度队列', 'V5 queue');$('tag').textContent=translate('只读', 'Read only')
    $('hint').textContent=codexProject==='v5'?translate('主控来自 Codex 会话 · 开发席仅有队列信号', 'Codex session leads · Workers report queue status only'):translate('仅队列状态 · 模型忙闲未知', 'Queue only · Model activity unknown')
    await v5();return
  }
  if(pid==='demo'||pid==='observed'){
    $('title').textContent=pid==='demo'?translate('协作办公室', 'Team office'):codexOnly?translate('Codex 研发实况', 'Live Codex session'):translate('外部运行实况', 'External activity')
    $('tag').textContent=pid==='demo'?translate('演示数据', 'Demo'):translate('只读', 'Read only')
    $('tag').className='tag sand'
    $('hint').textContent=pid==='demo'?translate('演示数据 · 点击工位查看任务', 'Demo · Select a desk to see its task'):translate('只读观察 · 不参与本机调度', 'Read only · Local scheduling disabled')
    if(codexOnly&&pid==='observed'){
      $('hint').textContent=translate('本机会话 · 只读', 'Local session · Read only')
      $('panel').innerHTML=translate('<h2>Codex 当前会话</h2><p>工位跟随这一会话的开始、活动和结束记录。点人物可核对采样时间和最近活动。接入团队项目后，派单、交接和汇报随调度自动播放。</p>', '<h2>Current Codex session</h2><p>Desks follow this session’s start, activity and end. Select a worker to check recent activity. Connected projects show assignments, handoffs and reports as they happen.</p>')
    }else if(pid==='observed')$('panel').innerHTML=translate('<h2>运行信号</h2><p>点击成员核对采样时间和任务，打开交接面板查看往返。外部观察数据不作为项目验收证据。</p>', '<h2>Activity</h2><p>Select a worker to check the last update and task. Open handoffs for details. External activity does not prove acceptance.</p>')
  }else await refresh(true)
}
// Only mount the read-only expedition on demand. Keep the office iframe alive.
bind('quest',async()=>{
  const target=id
  const {openQuest}=await import('./quest.mjs')
  if(current?.id===target&&target===id)
    openQuest(target,api,()=>id,translate)
})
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
    const terms={queued:translate('排队', 'Queued'),waiting:translate('等待条件', 'Waiting'),running:translate('队列标为运行', 'Running in queue'),blocked:translate('挂起', 'On hold'),review:translate('待复核', 'In review'),integrated:translate('已集成', 'Integrated'),other:translate('其他状态', 'Other')}
    const cards=Object.entries(v.by).map(([seat,s])=>'<section class="task"><h3>'+esc(seat)+translate('</h3><p>累计尝试 ', '</h3><p>Attempts ')+s.attempts+translate(' 次</p>', ' </p>')+Object.entries(terms).filter(([k])=>s[k]).map(([k,label])=>'<div class="line">'+label+'<span class="grow"></span>'+s[k]+'</div>').join('')+'</section>').join('')
    $('panel').innerHTML='<h2>'+(v.active?translate('允许调度', 'Scheduling enabled'):translate('已暂停', 'Paused'))+translate('</h2><p>轮次 ', '</h2><p>Round ')+esc(v.epoch)+' · '+new Date(v.at).toLocaleTimeString(locale)+translate(' 读取</p><div class="note">这里只能看到队列。没有进程心跳，无法确认模型是否在工作。</div><h3>纠偏通知</h3><p>待确认 ', ' updated</p><div class="note">Queue only. Without a recent signal, model activity is unknown.</div><h3>Corrections</h3><p>To confirm ')+(v.inbox.OPEN||0)+translate(' 件，待关闭 ', ' to close ')+(v.inbox.ACK||0)+translate(' 件</p>', ' </p>')+(cards||translate('<p>该项目还没有调度记录。</p>', '<p>No scheduling records yet.</p>'))
  }catch{if(id==='v5')$('panel').innerHTML=translate('<h2>状态未知</h2><p>暂时读不到指定队列，正在重试。</p>', '<h2>Status unknown</h2><p>Cannot read the queue. Retrying…</p>')}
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
const names={active:translate('开发中', 'In progress'),paused:translate('已暂停', 'Paused'),review:translate('待试用', 'Ready to try'),recorded:translate('外部试用快照', 'External test snapshot'),accepted:translate('已接收', 'Accepted'),archived:translate('已终止', 'Archived')}
function state(t){
  if(t.remote&&t.state==='CLAIMED')return t.facts.claimed?translate('已接单', 'Claimed'):t.facts.assigned?translate('待接单', 'Awaiting pickup'):t.remote.issue?translate('待派出', 'To assign'):translate('待发送', 'To send')
  return t.state==='READY'?(!t.remaining?translate('达到上限', 'Limit reached'):t.ready?translate('可领取', 'Available'):translate('等待条件', 'Waiting')):
    ({UNKNOWN:translate('信号中断', 'Signal lost'),CLAIMED:translate('已领取', 'Claimed'),RUNNING:translate('执行中', 'Running'),BLOCKED:translate('待处理', 'Needs attention'),SUBMITTED:translate('待核对', 'Review needed'),ACCEPTED:translate('已核对', 'Reviewed')})[t.state]
}
function row(t,i,automatic){
  const ok=t.state==='ACCEPTED'
  return '<div class="task"><div class="line"><b class="num '+(ok?'ok':'')+'">'+(ok?icon('check'):i+1)+'</b><h3>'+esc(t.name)+'</h3><span class="grow"></span><span class="badge '+(ok?'':'amber')+'">'+state(t)+'</span></div>'+
    '<p>'+esc(t.task)+'</p><div class="tiny">'+(t.assignment?esc(t.assignment.model)+' · ':'')+esc(t.business)+' · '+esc(t.state==='READY'&&!t.ready?t.gate:t.fix&&t.fix.state!=='CLOSED'?translate('返修 · ', 'Revision · ')+t.fix.reason:t.reason||(t.deps.length?translate('依赖 ', 'Requires ')+t.deps.join(translate('、',', '))+' · ':'')+t.level)+'</div><div class="line">'+
    button('t'+i,t.result?translate('查看交付', 'View files'):t.state==='BLOCKED'?translate('查看原因', 'See why'):automatic?translate('任务详情', 'Task details'):translate('任务与接入', 'Task and access'),'')+(t.turn?button('play'+i,icon('play')+translate('回放', 'Replay'),'text'):'')+'</div></div>'
}
function render(p){
  if(p.dispatch||p.detached)for(const t of p.tasks){
    if(t.state!=='READY')continue
    t.ready=false
    t.gate=p.detached?translate('等待原调度器重新接入', 'Waiting for the original scheduler'):p.dispatch.gates[t.id]||(!p.dispatch.active?translate('等主控授权调度', 'Waiting for scheduling approval'):translate('等待调度复核', 'Waiting for a scheduling review'))
  }
  const n=p.tasks.filter(t=>t.state==='ACCEPTED').length
  $('title').textContent=p.name;$('tag').textContent='v'+p.version+' · '+names[p.phase]
  $('tag').className='tag';$('hint').textContent=p.id===codexProject?translate('主控来自 Codex 会话 · 交接跟随调度记录', 'Codex session leads · Handoffs follow recorded assignments'):siteIds.includes(p.runner)?translate('本机程序 · 点击工位查看交付状态', 'Local programs · Select a desk to check progress'):p.mode==='quick'?translate('本机程序生成 · 不调用模型', 'Generated locally · No AI model'):translate('任务席显示接入端信号 · 模型和用量未核实', 'Worker signals only · Models and usage unverified')
  const panel=$('panel'),y=panel.scrollTop,focused=panel.contains(document.activeElement)?document.activeElement.id:''
  const needsBrief=p.preparing||p.pendingCriteria.length>0
  const canEnable=!p.backend&&!p.dispatch&&!p.detached&&!needsBrief&&p.phase==='active'&&runnerId&&p.id===profileId&&!p.runner&&!p.total&&p.phase==='active'&&p.tasks.every(t=>!t.bound)
  const summary=p.backend&&!p.candidate?'':p.candidate?'<div class="note"><b>'+(p.backend?translate('历史候选 · ', 'Previous build · ')+new Date(Math.max(...p.tasks.map(t=>t.release?.at||t.result.at))).toLocaleString(locale):p.review?translate('已记录人工试用', 'Manual test recorded'):translate('文件已打包', 'Files ready'))+'</b><p>'+(p.backend?(p.review?.asOf?translate('试用快照 · ', 'Test snapshot · ')+new Date(p.review.asOf).toLocaleString(locale)+translate(' · 核对修订 ', ' · Review revision ')+p.review.checkRevision+translate(' · 来源策略 ', ' · Source policy ')+esc(p.review.policy.slice(0,12))+translate(' · 无发布授权。使用前须在执行平台重新核准。', ' · No release permission. Confirm on the execution platform before use.'):translate('可离线核查。记录试用前后将复核外部证据，仅保存历史快照。', 'Check offline. External evidence is reviewed before and after recording. Only a snapshot is saved.')):p.review?translate('仅本机人工记录，未自动发布。', 'Manual record on this computer. Nothing has been published.'):siteIds.includes(p.runner)?translate('下载并解压，打开 page/index.html 试用。', 'Unzip the download and open page/index.html to try it.'):translate('构建结果一致。请下载后实际试用。', 'Builds match. Download and try the result.'))+'</p></div>'+button('download',icon('download')+translate('下载试用版 ZIP', 'Download ZIP'))+
     (p.review?'':'<div class="separator"></div>'+button('accept',p.backend?translate('复核并记录试用快照', 'Review and record test snapshot'):translate('记录试用结果', 'Record test results'),'wide')):p.phase==='paused'?translate('<div class="note">已暂停。原来的任务不能再提交，请确认外部进程已经停止。</div>', '<div class="note">Paused. Old submissions are blocked. Check that external processes have stopped.</div>'):p.dispatch||p.detached?'<div class="note">'+(p.detached?translate('请用原模型池和执行器重新接入。', 'Reconnect with the original model pool and runner.'):p.dispatch.active?translate('按依赖和可用通道补位，交付核对后开放下游。', 'Ready tasks use available slots. Review each handoff to unlock dependent tasks.'):translate('按任务书核对能力和路由，实测通过后可授权。', 'Check the brief, capabilities and routing. Approve after a successful test.'))+'</div>':p.runner?'<div class="note">'+([runnerId,...siteIds].includes(p.runner)?translate('先检查已交的文件。确认后，下一步才会开始。', 'Review the submitted files to unlock the next step.'):translate('原执行器未连接，请用同一版本重新启动。', 'Original runner disconnected. Restart with the same version.'))+'</div>':p.mode==='custom'?translate('<div class="note">点「任务与接入」下载接入卡。你核对交付后，下一席才能领取。</div>', '<div class="note">Open Task and access to download a card. Review each handoff before the next worker starts.</div>'):''
  const custom=p.mode==='custom'&&!siteIds.includes(p.runner)
  const alert=p.tasks.find(t=>!t.remaining&&['BLOCKED','READY'].includes(t.state))
  const plan=custom?button('plan',translate('协作与决策<span class="badge">', 'Team decisions<span class="badge">')+(p.requests.length?p.requests.length+translate(' 待回应', ' awaiting a reply'):Object.keys(p.decisions).length+translate(' 条约定', ' agreements'))+'</span>'+icon('arrow'),'wide'):''
  const ended=p.phase==='archived'
  const workspaceButtons=custom?'<div class="actions">'+button('book',needsBrief?translate('确认任务书', 'Confirm brief'):translate('任务书', 'Project brief'),needsBrief?'primary':'')+button('threads',translate('项目会话', 'Conversations')+(p.pendingMessages?' · '+p.pendingMessages+translate(' 未读', ' unread'):''),'')+'</div>':''
  const info=needsBrief&&p.phase==='active'?translate('<div class="note">待确认 ', '<div class="note">To confirm ')+(p.pendingCriteria.length||p.tasks.length)+translate(' 项。先到「协作与决策」补齐规则，再逐项核对正例和反例。</div>', ' items. Add rules in Team decisions and check both passing and failing examples.</div>'):summary
  const obligations=p.tasks.flatMap(t=>Object.values(t.requirements||{}))
  const coverage=obligations.length?' · '+obligations.filter(r=>r.covered).length+' / '+obligations.length+translate(' 项要求已关联方法', ' requirements with a check'):''
  const scope=p.assurance?'<p class="tiny">'+(p.assurance==='strict'?translate('逐项验证', 'Check each requirement'):translate('允许人工复核', 'Manual review allowed'))+' · '+p.tasks.filter(t=>['comparison','probe'].includes(t.facts.coverage)).length+' / '+p.tasks.length+translate(' 席已配置比对或入口验证', ' workers with value or entry checks')+coverage+'</p>':custom?translate('<p class="tiny">旧版任务书 · 未强制逐项确认与实测记录</p>', '<p class="tiny">Legacy brief · Individual confirmations and test records optional</p>'):''
  panel.innerHTML=translate('<div class="line"><h2>项目进展</h2><span class="grow"></span>', '<div class="line"><h2>Progress</h2><span class="grow"></span>')+button('proof',icon('proof')+translate('证据', 'Evidence'),'text')+'</div><p>'+esc(p.goal)+translate('</p><div class="line"><b>已检查的任务</b><span class="grow"></span>', '</p><div class="line"><b>Tasks reviewed</b><span class="grow"></span>')+n+' / '+p.tasks.length+'</div><div class="progress"><div style="width:'+n/p.tasks.length*100+'%"></div></div>'+scope+workspaceButtons+plan+(ended?translate('<p>计划已终止，记录仅供查阅。</p>', '<p>Plan closed. Records are read only.</p>'):info)+
   (!ended&&alert?'<div class="note fail">'+esc(alert.name)+translate(' 已达上限。请复盘后终止原计划，另立分工。</div>', ' reached the attempt limit. Review what happened and close the plan before reassigning.</div>'):'')+
   (p.phase==='accepted'&&!p.backend?button('nextStage',translate('开启下一阶段', 'Start next stage'),'wide'):'')+
   (p.backend?'<section class="backend"><div class="line"><b>'+esc(p.backend.name)+'</b><span class="grow"></span>'+esc(!p.backend.online?translate('等待连接', 'Connecting'):p.backend.active?translate('已授权', 'Authorized'):translate('仅观察', 'Observe only'))+'</div>'+
     (p.backend.target?'<p>'+esc(p.backend.target)+' · '+p.backend.available.length+' / '+p.backend.total+translate(' 席已登记可派</p>', ' workers ready</p>'):'')+
     (!p.backend.conditional&&p.tasks.some(t=>t.deps.length)?translate('<p role="status">当前连接不能原子核对前置结果。有依赖的任务保留在本机，不会外发。独立任务仍可按授权派发。</p>', '<p role="status">This connection cannot verify inputs at the moment of assignment. Dependent tasks stay local. Authorized independent tasks can still be sent.</p>'):'')+
     (p.backend.stopping?translate('<p role="status">外部任务正在停止，等待撤销与对账。暂停仅阻止新请求。</p>', '<p role="status">Waiting for external cancellations and confirmation. Pausing only blocks new requests.</p>'):'')+
     (p.backend.error?'<p role="status">'+esc(p.backend.error)+'</p>':'')+
     (p.backend.ticket?button('backendInfo',p.backend.active?translate('查看外部运行', 'View external runs'):translate('核对执行范围', 'Check scope'),'wide'):'')+'</section>':'')+
   (p.detached?translate('<div class="note">持续调度未连接，请使用原配置重新接入。</div>', '<div class="note">Scheduler disconnected. Reconnect with the original settings.</div>'):'')+
   (p.dispatch?button('openDispatch',translate('调度与方向复核 · ', 'Scheduling and review · ')+(p.dispatch.alert?translate('需核实', 'Check needed'):p.dispatch.testing?translate('实测中', 'Testing'):p.phase!=='active'?translate('停止派单', 'Stop assigning'):p.dispatch.active?translate('值守中', 'Monitoring'):translate('待授权', 'Needs approval')),'wide')+
      (p.dispatch.alert?'<p>'+esc(p.dispatch.alert)+'</p>':''):'')+
   (canEnable?button('enable',translate('使用本机执行器', 'Use local runner')):'')+
   (ended?'':'<div class="actions">'+button('revise',icon('pencil')+translate('变更目标', 'Change goal'),'')+(!p.candidate?button('pause',p.phase==='paused'?icon('play')+translate('恢复', 'Resume'):icon('pause')+translate('暂停', 'Pause'),''):'')+'</div>')+
   p.tasks.map((t,i)=>row(t,i,p.backend||p.dispatch||p.runner||p.mode==='quick')).join('')+translate('<br><h3>最近协作</h3>', '<br><h3>Recent activity</h3>')+p.events.slice(0,6).map(e=>'<div class="event"><time>'+new Date(e.at).toTimeString().slice(0,5)+'</time><div>'+esc(e.text)+'</div></div>').join('')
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
    modal('<h2>'+esc(b.name)+translate(' · 外部执行</h2><p>', ' · External worker</h2><p>')+esc(b.target)+'</p><p>'+esc(b.watch)+'</p>'+
      translate('<h3>获准的接收方</h3><p>名称来自配置，无法证明实际模型身份或用量。</p>', '<h3>Approved recipients</h3><p>Names come from settings. Actual models and usage are unverified.</p>')+
      b.routes.map(r=>'<p><b>'+esc(r.id)+' · '+esc(r.model)+'</b><br>'+esc(r.actor)+translate('<br>可接收 ', '<br>Available ')+esc(r.tasks.join(translate('、',', ')))+'</p>').join('')+
      p.tasks.map(t=>'<div class="note"><b>'+esc(t.name)+'</b><p>'+esc(t.remote?t.level:t.result?translate('已收件 · ', 'Received · ')+(t.facts.claimed?translate('已见接单记录', 'Claim recorded'):translate('接单未获证实', 'Claim unverified')):b.gates[t.id]||translate('可派出', 'Ready'))+'</p>'+
        (t.result?.external?'<p>'+(!b.online?translate('当前离线', 'Offline'):b.lastCheck?.[t.id]?.seal===t.seal?translate('上次复核一致 · ', 'Last verified · ')+new Date(b.lastCheck[t.id].at).toLocaleTimeString(locale):translate('当前有效性待核', 'Current status unverified'))+'</p>':'')+
        (t.remote||t.result?.external?translate('<p>工单 ', '<p>Ticket ')+esc((t.remote||t.result.external).issue||translate('未分配', 'Unassigned'))+translate('<br>运行 ', '<br>Run ')+esc((t.remote||t.result.external).run||translate('待确认', 'To confirm'))+'</p>':'')+'</div>').join('')+
      translate('<p>外部后端负责排队和重试。每项放行前仍须核对当前交付。停止时先暂停项目，再核对远端是否已停。</p>', '<p>The external service queues and retries tasks. Review the current files before approval. Check external cancellations when stopping.</p>')+
      translate('<details><summary>执行策略摘要与事件游标</summary><pre>', '<details><summary>Execution policy and event position</summary><pre>')+esc(b.policy)+'\n'+esc(b.cursor)+'</pre></details>'+
      (ready?translate('<label><input type="checkbox" id="remoteOK"> 已核对授权、费用和接收方，同意发送任务书、约定及已通过的上游文件。</label>', '<label><input type="checkbox" id="remoteOK"> I checked permissions, cost and recipients. Send the brief, agreements and approved inputs.</label>')+button('startBackend',translate('授权本轮执行', 'Authorize this run'),'primary'):b.active?'': translate('<p>请先确认任务书并检查连接。</p>', '<p>Confirm the brief and check the connection first.</p>')))
    if(ready)bind('startBackend',()=>change(p,'authorizeBackend',{ticket:b.ticket,approved:$('remoteOK').checked}))
  })
  if(p.dispatch)bind('openDispatch',()=>desk(p,{modal,bind,cmd,esc,button,refresh,inventory:showInventory,latest:()=>current}))
  if(canEnable)bind('enable',()=>{
    modal(translate('<h2>授权本机执行器</h2><p>核实以下程序摘要、数据权限与费用后，将按依赖启动就绪的分工。最多同时 ', '<h2>Authorize local runner</h2><p>Check the program ID, data access and costs before starting ready tasks. ')+parallel+translate(' 席，执行器会收到目标与已核对的上游文件。</p><pre>', ' workers. The runner receives the goal and approved files.</p><pre>')+esc(runnerId)+translate('</pre><label><input type="checkbox" id="approved"> 我已核实，允许本项目使用这份程序</label>', '</pre><label><input type="checkbox" id="approved"> I checked this program and allow it for this project</label>')+button('runNow',translate('开始协作', 'Start work')))
    bind('runNow',()=>change(p,'enable',{runner:runnerId,approved:$('approved').checked}))
  })
  if(!ended&&!p.candidate)bind('pause',()=>change(p,p.phase==='paused'?'resume':'pause'))
  if(!ended)bind('revise',()=>{
    modal(translate('<h2>变更项目目标</h2><div class="note">当前版本将保留在历史中。旧卡和未完成的提交会失效，执行次数继续累计。外部旧进程须另行停止。</div>', '<h2>Change project goal</h2><div class="note">This version stays in history. Old cards and unfinished submissions expire. Attempts still count.</div>')+
      field('newgoal',translate('新目标', 'New goal'),p.goal,3,600)+(p.mode==='quick'?field('newitems',translate('清单事项', 'Checklist items'),p.items.join('\n'),4,1500):
      field('newyes',translate('完成条件', 'Pass criteria'),p.accept,2,360)+field('newno',translate('必须拒绝', 'Reject if'),p.avoid,2,360))+(p.runner?translate('<label><input id="noRunning" type="checkbox"> 已核实旧进程停止，允许执行新版</label>', '<label><input id="noRunning" type="checkbox"> I verified the previous process stopped. Allow the new version.</label>'):'')+button('save',translate('启用 v', 'Start v')+(p.version+1)))
    bind('save',()=>change(p,'revise',{stopped:!!$('noRunning')?.checked,goal:input('newgoal'),...p.mode==='quick'?{items:input('newitems').split('\n')}:{accept:input('newyes'),avoid:input('newno')}}))
  })
  if(p.candidate){
    bind('download',async()=>{
      const blob=await cmd(p,'download',{candidate:p.candidate},true)
      const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
      if(h!==p.candidate)throw Error(translate('候选与当前摘要不符', 'Build does not match the current hash'))
      download(p.id+'-v'+p.version+'.zip',blob)
      await refresh(true)
    })
    if(!p.review)bind('accept',()=>{
      modal(translate('<h2>记录试用结果</h2>', '<h2>Record test results</h2>')+(p.backend?translate('<p>外部记录仅说明本次核验时观察到的状态。部署或外发前须另行核准。</p>', '<p>External records reflect this check only. Deployment and sharing require separate approval.</p>'):'')+translate('<p>先下载当前候选，核实同一版本。这里保存本机人工记录，不能代替独立身份认证。</p><pre>', '<p>Download and check this exact build first. A local test record does not replace independent approval.</p><pre>')+p.candidate+'</pre>'+
        field('positive',translate('正常操作 · ', 'Expected behavior · ')+esc(p.accept),'',2,240)+field('negative',translate('反例 · ', 'Failure case · ')+esc(p.avoid),'',2,240)+
        translate('<label><input type="checkbox" id="tried"> 我已试用此候选，正常操作和反例均符合要求</label>', '<label><input type="checkbox" id="tried"> I tried this build and both cases met the requirements</label>')+button('save',p.backend?translate('记录快照 · 无发布授权', 'Record snapshot · No release permission'):translate('记录接收', 'Accept build')))
      bind('save',()=>change(p,'accept',{candidate:p.candidate,positive:input('positive'),negative:input('negative'),tried:$('tried').checked}))
    })
  }
  bind('proof',async()=>{const a=await api('/api/audit?project='+p.id);modal(translate('<h2>交付证据</h2><div class="note">本机只读复查 · ', '<h2>Delivery evidence</h2><div class="note">Local read-only check · ')+(a.issues.length?esc(a.issues.join(' / ')):translate('未发现状态冲突', 'No conflicting status found'))+translate('<br>已核实本机执行回执 ', '<br>Verified local receipts ')+a.processes+translate(' 份。没有独立供应商证明。</div><p>项目 ', ' · No independent provider evidence.</div><p>Project ')+p.id+' · v'+p.version+translate('<br>执行次数 ', '<br>Attempts ')+p.total+' / '+p.cap+translate('，每席最多三次。</p>', ', up to three per worker.</p>')+
    translate('<h3>完成条件</h3><p>', '<h3>Pass criteria</h3><p>')+esc(p.accept)+translate('</p><h3>必须拒绝</h3><p>', '</p><h3>Reject if</h3><p>')+esc(p.avoid)+translate('</p><h3>候选 SHA-256</h3><pre>', '</p><h3>Build SHA-256</h3><pre>')+esc(p.candidate||translate('尚未生成', 'Not generated'))+'</pre>'+
    translate('<h3>分项证据</h3>', '<h3>Task evidence</h3>')+p.tasks.map(t=>'<b>'+esc(t.name)+'</b>'+facts(t)).join('')+
    translate('<h3>来源判断</h3><p>', '<h3>Source</h3><p>')+(p.mode==='quick'?translate('本机确定性生成，未调用模型。', 'Generated locally without a model.'):translate('接入卡仅证明席位权限。无独立供应商回执时，实际模型与费用未知。', 'Cards prove role access only. Model and cost are unknown without independent provider receipts.'))+'</p>'+
    (p.review?translate('<h3>人工试用</h3><p>', '<h3>Manual test</h3><p>')+esc(p.review.positive)+'<br>'+esc(p.review.negative)+'</p>':'')+translate('<p>文件摘要证明内容一致。下游业务使用、模型来源和独立验收须另行核实。</p>', '<p>Hashes confirm matching files. Check downstream use, model source and independent acceptance separately.</p>'))})
}
function facts(t){
  const f=t.facts
  const pulse=f.at&&Date.now()-f.at>12000?'stale':f.heartbeat
  return '<dl class="impact facts">'+[
    [translate('工位', 'Desk'),f.registered?translate('已登记', 'Registered'):translate('未登记', 'Unregistered')],
    [translate('指派', 'Assignment'),f.assigned?translate('外部指派已确认', 'External assignment confirmed'):t.remote?translate('尚未确认', 'Unconfirmed'):translate('无外部指派', 'No external assignment')],
    [translate('领取', 'Claim'),f.claimed?f.assigned?translate('有接单记录', 'Claim recorded'):translate('持有租约', 'Lease held'):f.assigned?translate('未见接单凭证', 'No claim receipt'):f.attempts?translate('无当前租约', 'No active lease'):translate('尚未领取', 'Not claimed')],
    [translate('运行编号', 'Run ID'),f.run||translate('未见外部运行', 'No external run')],
    [translate('约定', 'Agreement'),!t.subscribed.length?translate('本轮无约定', 'None this round'):f.acknowledged?translate('已确认版本，采纳效果看逐项核查', 'Version confirmed. Check each item for adoption.'):translate('未收到版本确认', 'No version confirmation')],
    [translate('运行快照', 'Run snapshot'),({fresh:translate('近期心跳', 'Recent activity'),stale:translate('已过期', 'Expired'),none:translate('无当前心跳', 'No current signal')})[pulse]+(f.at?' · '+new Date(f.at).toLocaleTimeString(locale):'')+(f.processObserved?translate(' · 有进程记录', ' · Process recorded'):'')],
    [translate('文件', 'Files'),f.submitted?translate('已收件', 'Received'):translate('无本轮交付', 'No files this round')],
    [translate('核查', 'Checks'),({passed:translate('已通过登记的比对', 'Registered checks passed'),failed:translate('失败或证据不足', 'Failed or insufficient evidence'),unverified:translate('业务未验证', 'Behavior unverified'),local:translate('仅本机人工记录', 'Local manual record only'),pending:translate('待核查', 'Pending')})[f.check]+(f.released?translate(' · 已记录放行', ' · Approved'):translate(' · 未放行', ' · Not approved'))],
    [translate('供应商', 'Provider'),translate('模型与用量未核实', 'Model and usage unverified')]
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
    const status=v?translate('已留本机记录', 'Recorded locally'):({PASS:translate('制品符合', 'Files match'),FAIL:translate('不符', 'Mismatch'),UNKNOWN:translate('证据不足', 'Insufficient evidence'),REVIEW:translate('待指定人核对', 'Waiting for reviewer')})[r?.status]||(t.requirements?.[k]?.covered===false?translate('缺少关联检查', 'Missing check'):translate('等待交付', 'Awaiting files'))
    return '<div class="note"><b>'+esc(k)+' · v'+d.version+' · '+status+'</b><p>'+esc(d.kind==='forbidKey'?translate('禁止字段 ', 'Forbidden fields ')+d.value:d.value)+'</p>'+
      translate('<div class="tiny">负责人 ', '<div class="tiny">Owner ')+esc(d.owner)+' · '+esc(d.scopeReason||d.rationale||translate('核对规则 ', 'Check rules ')+(t.requirements?.[k]?.rules||[]).join(translate('、',', ')))+'</div>'+
      (v?'<p>'+esc(v.reviewer)+' · '+esc(v.observed.positive)+' / '+esc(v.observed.negative)+'</p>':'')+'</div>'
  }).join('')
  const claims=(t.targets||[]).map(g=>{
    const proof=res?.targetProofs?.find(v=>v.id===g.id)
    const scope=proof?.kind==='shape'?translate('仅结构，取值未验证', 'Structure only · Values unverified'):translate('业务值', 'Values')
    const mark=proof?scope+' · '+({PASS:translate('通过', 'Passed'),FAIL:translate('不符', 'Mismatch'),UNKNOWN:translate('待核', 'Pending')}[proof.status]||translate('缺证', 'Missing evidence')):translate('待核', 'Pending')
    return '<p>'+esc(g.id)+' · '+esc(g.basis)+' · '+esc(mark)+' · '+esc(JSON.stringify(g.rule))+'</p>'
  }).join('')
  const checks=claims+(res?.checks||[]).map(c=>'<p>'+esc(c.file)+translate(' · 第 ', ' · Item ')+c.index+translate(' 项', ' ')+(c.status==='PASS'?translate('通过', 'Passed'):c.status==='FAIL'?translate('不符', 'Mismatch'):translate('缺少有效证据', 'No valid evidence'))+'</p>').join('')
  const probe=t.probe?translate('<p>实际入口验证 · ', '<p>Entry test · ')+esc(({PASS:translate('通过', 'Passed'),FAIL:translate('不符', 'Mismatch'),UNKNOWN:translate('证据不足', 'Insufficient evidence')})[t.proof?.status]||translate('待验证', 'Untested'))+'</p>'+
      (t.proof?.controls?translate('<p>已核对样本 ', '<p>Samples checked ')+t.proof.controls.length+translate(' 项', ' ')+(t.proof.reason?' · '+esc(t.proof.reason):'')+'</p>':'')+
      (t.proof?.cases?Object.entries(t.proof.cases).map(([k,v])=>'<p>'+({positive:translate('正例', 'Passing example'),negative:translate('反例', 'Failing example'),changed:translate('改变输入', 'Changed input')})[k]+translate(' · 预期 ', ' · Expected ')+esc(v.expected)+translate(' · 实际 ', ' · Actual ')+esc(v.actual)+'</p>').join(''):'')+
      (t.state==='SUBMITTED'&&active?button('verifyEntry',translate('运行已授权验证器', 'Run authorized verifier'),'wide'):''):''
  modal('<h2>'+esc(t.name)+' · '+state(t)+'</h2><p>'+esc(t.task)+'</p><div class="note">'+(p.mode==='quick'?translate('本机程序', 'Local program'):(translate('交付目录 ', 'Output folder ')+esc(t.scope)+'/'))+translate(' · 已执行 ', ' · Attempts ')+t.turn+translate(' 次<br>需先完成 ', ' <br>Requires ')+esc(t.deps.join(translate('、',', '))||translate('无', 'None'))+'</div>'+
   (p.assurance?translate('<p>执行人 ', '<p>Worker ')+esc(t.assignee)+translate(' · 资源 ', ' · Resources ')+esc(t.resource)+'</p>'+facts(t)+
     (t.criteria?translate('<h3>确认过的标准</h3><p>正例 · ', '<h3>Confirmed criteria</h3><p>Passing case · ')+esc(t.criteria.positive)+translate('<br>反例 · ', '<br>Failure case · ')+esc(t.criteria.negative)+'</p>':translate('<p>等待确认任务书。</p>', '<p>Waiting for brief confirmation.</p>'))+
     (t.observation?translate('<h3>本机人工复核</h3><p>', '<h3>Local manual review</h3><p>')+esc(t.observation.positive)+'<br>'+esc(t.observation.negative)+'</p>':''):'')+
   (decisions?translate('<h3>本席约定</h3>', '<h3>Role agreements</h3>')+decisions+'<div class="tiny">'+(t.adopted?translate('已确认本轮约定版本', 'Current version confirmed'):translate('尚未确认本轮版本', 'Current version not confirmed'))+'</div>':'')+
   (t.remote?.unresolved?translate('<p>按以下授权键在外部系统查找待撤销的工单</p><pre>', '<p>Find the external ticket to cancel using this authorization key</p><pre>')+esc(t.remote.unresolved)+'</pre>'+field('foundIssue',translate('工单 UUID', 'Ticket UUID'))+button('locate',translate('核对并补登记撤销', 'Verify and record cancellation')):'')+
   (res&&t.direction?translate('<div class="note"><b>方向复核 · ', '<div class="note"><b>Direction review · ')+({allow:translate('符合', 'On track'),hold:translate('有疑点', 'Needs attention'),pending:translate('待核对', 'Review needed')})[t.direction.verdict]+'</b><p>'+esc(t.direction.reason)+'</p>'+
     (t.direction.verdict==='hold'&&active?field('reviewReason',translate('重新复核依据', 'Reason to review again'),'',2,180)+button('revisit',translate('授权再复核一次', 'Allow one more review'),'wide'):'')+'</div>':'')+
   (res&&p.mode==='custom'?'<div class="note'+(ready?'':' fail')+'">'+(t.missingFiles?.length?translate('<p>缺少必需文件 · ', '<p>Missing files · ')+esc(t.missingFiles.join(translate('、',', ')))+'</p>':'')+(checks||probe?translate('<b>验收依据</b>', '<b>Review criteria</b>')+checks+probe:translate('业务未独立验证，请实际试用并核对。', 'Behavior has not been independently verified. Try it yourself.'))+'</div>':'')+
   (t.fix?translate('<h3>返修记录</h3><p>', '<h3>Revisions</h3><p>')+esc(t.fix.reason)+translate('</p><pre>原文件 ', '</p><pre>Original file ')+esc(t.fix.previous)+'</pre><p>'+esc(({OPEN:translate('等待原席领取', 'Waiting for original worker'),CLAIMED:translate('已领取返修', 'Revision claimed'),RECHECK:translate('已交回，等待复验', 'Ready for another review'),CLOSED:translate('已关闭 · ', 'Closed · ')+t.fix.evidence})[t.fix.state])+'</p>':'')+
   (res?translate('<h3>提交记录</h3><p>', '<h3>Submission</h3><p>')+esc(res.origin)+'<br>'+esc(res.test)+'</p><pre>'+esc(res.hash)+(res.process?translate('\n进程 ', '\nProcess ')+res.process.pid+translate(' · 退出 ', ' · Exit ')+res.process.exit+translate('\n执行器 ', '\nRunner ')+esc(res.process.adapter):'')+'</pre><div id="files"></div>'+
      (active&&ready&&t.state==='SUBMITTED'?translate('<p>点开文件名，看看内容和检查结果。确认后，下一步就能使用这些文件。这里不会运行文件里的代码。</p>', '<p>Open each file to check its contents and results. Approval lets the next task use it. Code in files is not executed here.</p>')+reviews.map((k,i)=>field('reviewer'+i,esc(k)+translate(' · 请填写指定核对人 ', ' · Enter the assigned reviewer ')+esc(p.decisions[k].reviewer),'',0,48)+field('pos'+i,translate('正例实测', 'Passing test result'),'',2,240)+field('neg'+i,translate('反例实测', 'Failing test result'),'',2,240)).join('')+(manual?translate('<p>本项缺少值比对或入口验证。请记录实际操作和观察结果，不能代替独立审批。</p>', '<p>No value or entry check. Record what you did and saw. This does not replace independent approval.</p>')+field('seenYes',translate('正例实测', 'Passing test result'),'',2,240)+field('seenNo',translate('反例实测', 'Failing test result'),'',2,240):'')+t.pending.map((f,i)=>field('evidence'+i,translate('复验 · ', 'Retest · ')+esc(f.reason),'',2,240)).join('')+button('pass',translate('确认文件，允许下一步使用', 'Approve files and continue')):'')+
      (p.mode==='custom'&&!siteIds.includes(p.runner)&&['active','review'].includes(p.phase)?field('reason',translate('纠偏意见 · 只退回受影响的分工', 'Feedback · Return only affected tasks'),'',2,200)+button('reject',translate('退回原席', 'Send back'),'danger wide'):''):
    canGet?translate('<h3>连接这个开发席</h3><p>把卡放在已授权的本机目录。仅交给这一席，切勿上传。重新生成后旧卡失效。请在 ACP 目录执行。</p>', '<h3>Connect this worker</h3><p>Keep the card in an authorized local folder. Only share it with this worker. Never upload it. A replacement invalidates the old card. Run from the ACP folder.</p>')+button('grant',t.bound?translate('重新生成接入卡', 'Replace access card'):translate('下载接入卡', 'Download access card'))+translate('<pre>python3 -B agent.py 卡文件路径 pull\n', '<pre>python3 -B agent.py CARD_PATH pull\n')+(t.subscribed.length?translate('python3 -B agent.py 卡文件路径 adopt\n', 'python3 -B agent.py CARD_PATH adopt\n'):'')+translate('python3 -B agent.py 卡文件路径 submit "自测结果和未测项"</pre><p>从任务卡读取目标，只把交付文件放进新建的 output 目录。也可以使用 run 模式连接已批准的本机程序。</p>', 'python3 -B agent.py CARD_PATH submit "test results and untested cases"</pre><p>Read the task card and put only deliverables in a new output folder. Use run mode for approved local programs.</p>'):
    '<p>'+esc(t.reason||(t.state==='READY'&&!t.ready?t.gate||translate('正在等前置文件通过核对。', 'Waiting for required files to pass review.'):t.state==='RUNNING'?translate('程序正在执行，完成后会在这里交回文件。', 'The program is running. Files will appear here.'):translate('暂时无法领取，请检查权限、暂停状态和剩余次数。', 'Cannot claim yet. Check access, pauses and remaining attempts.')))+'</p>')+
    (active&&!res&&!['RUNNING','CLAIMED'].includes(t.state)?t.pending.filter(f=>p.version>f.version).map((f,i)=>field('replaceWhy'+i,translate('新版已替代此要求时，填写依据 · ', 'Why the new version replaces this requirement · ')+esc(f.reason),'',2,240)+button('replaceIssue'+i,translate('按新目标替代', 'Replace with new goal'),'text')).join(''):'')+
    (t.state==='BLOCKED'&&active&&t.remaining?(t.failures>=2?field('why',translate('本次继续的依据', 'Reason to continue'),'',2,180):'')+(t.stop?field('stopNote',translate('停机或撤销写权限的证据', 'Evidence of shutdown or revoked write access'),'',2,240):'')+translate('<label><input id="stopped" type="checkbox"> 已确认旧进程停止</label>', '<label><input id="stopped" type="checkbox"> I confirmed the old process stopped</label>')+button('retry',translate('允许重新领取', 'Allow another attempt')):''))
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
    $('quest').hidden=false
    $('online').innerHTML=translate('<i></i>仅本机', '<i></i>Local')
  }catch(e){$('online').textContent=translate('连接中断', 'Disconnected');if(force)throw e}finally{polling=false}
}
try{
  const release=await api('/api/version')
  if(release.version!==releaseVersion||!/^[0-9a-f]{64}$/.test(release.build))mismatch()
  releaseBuild=release.build
  const initial=resumeProject()
  try{await list(initial)}
  catch(e){
    if(e.code!==401)throw e
    session=(await api('/pair',{})).session;localStorage.acpSession=session
    await list(initial)
  }
  setInterval(()=>{if(!document.hidden)refresh()},1250)
  setInterval(()=>{if(id==='v5'&&!document.hidden)v5()},3000)
}catch(e){
  $('connection').textContent=e.message;$('connection').hidden=false
  for(const key of ['projects','preview','start'])$(key).disabled=true
}
