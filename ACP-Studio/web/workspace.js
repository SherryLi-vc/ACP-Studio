import {t as tr,locale} from './room/i18n.js'
// Home is a directory. Conversations are selected within one project only.
const $=id=>document.getElementById(id)
const safe=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const btn=(id,label,cls='')=>'<button type="button" class="'+cls+'" id="'+id+'">'+safe(label)+'</button>'
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
const statuses={active:tr('进行中','Active'),done:tr('已结束','Finished'),pinned:tr('置顶','Pinned'),prepare:tr('待确认','Awaiting confirmation'),attention:tr('待处理','Needs attention'),ready:tr('待领取','Ready to claim'),inflight:tr('有在途任务','In progress'),review:tr('待试用','Ready to try'),paused:tr('暂停','Paused'),archived:tr('已终止','Stopped'),recorded:tr('试用快照','Trial snapshot'),accepted:tr('已接收','Accepted')}
const phase={READY:tr('待领取','Ready to claim'),BLOCKED:tr('受阻','Blocked'),CLAIMED:tr('已领取','Claimed'),RUNNING:tr('执行中','Running'),UNKNOWN:tr('信号中断','Signal lost'),SUBMITTED:tr('待核对','Awaiting review'),ACCEPTED:tr('已核对','Reviewed')}
const kind={group:tr('讨论组','Group'),main:tr('主会话','Main conversation'),task:tr('任务','Task')}
const pager=(prev,next,text)=>'<div class="line paging">'+btn('prev',tr('上一页','Previous'),'text')+'<span class="grow tiny">'+safe(text)+'</span>'+btn('after',tr('下一页','Next'),'text')+'</div>'

export function directory({modal,api,bind,go,notify}){
  modal('<h2>'+tr('项目目录','Projects')+'</h2><div class="findbox"><input id="query" type="search" placeholder="'+tr('搜索项目、编号、标签或目标','Search by name, ID, tag or goal')+'" aria-label="'+tr('搜索项目','Search projects')+'" maxlength="80">'+
    '<select id="filter" aria-label="'+tr('项目筛选','Filter projects')+'"><option value="">'+tr('全部项目','All projects')+'</option>'+
    ['attention','pinned','inflight','active','review','paused','done'].map(k=>'<option value="'+k+'">'+statuses[k]+'</option>').join('')+
    '</select></div><div id="results" aria-live="polite"></div>')
  const area=$('results')
  let generation=0,timer
  async function search(offset=0){
    const s=++generation
    const query=new URLSearchParams({q:$('query').value,status:$('filter').value,offset})
    const data=await api('/api/catalog?'+query)
    if(!area.isConnected||s!==generation)return
    area.innerHTML='<div class="tiny">'+data.total+tr(' 个项目',data.total===1?' project':' projects')+'</div>'+
      (data.items.map((p,i)=>'<div class="project-hit"><button class="roomlink" id="open'+i+'"><b>'+safe(p.name)+'</b><span class="tiny">'+
        safe([p.pinned?tr('置顶','Pinned'):'',p.tag,statuses[p.status],p.done+' / '+p.total,p.id.slice(-6)].filter(Boolean).join(' · '))+'</span><span class="tiny">'+safe(p.hint)+'</span></button>'+
        btn('mark'+i,tr('整理','Organize'),'text')+'</div>').join('')||'<p>'+tr('没有匹配的项目。','No matching projects.')+'</p>')+
        pager(null,null,Math.floor(offset/data.limit)+1+' / '+Math.max(1,Math.ceil(data.total/data.limit)))
    data.items.forEach((p,i)=>{
      bind('open'+i,()=>go(p))
      bind('mark'+i,()=>{
        const el=$('mark'+i).closest('.project-hit')
        el.innerHTML='<label>'+tr('分组标签','Group tag')+'<input id="tag'+i+'" maxlength="32" value="'+safe(p.tag)+'"></label>'+
          '<label><input type="checkbox" id="pin'+i+'" '+(p.pinned?'checked':'')+'>'+tr('置顶','Pinned')+'</label>'+btn('save'+i,tr('保存','Save'),'primary')
        bind('save'+i,async()=>{
          await api('/command',{project:p.id,action:'mark',tag:$('tag'+i).value,pinned:$('pin'+i).checked})
          await search(0)
        })
      })
    })
    $('prev').disabled=!offset
    $('after').disabled=offset+data.limit>=data.total
    bind('prev',()=>search(offset-data.limit))
    bind('after',()=>search(offset+data.limit))
  }
  $('query').oninput=()=>{
    clearTimeout(timer);generation++
    timer=setTimeout(()=>{if(area.isConnected)search().catch(e=>notify(e.message))},160)
  }
  $('filter').onchange=()=>search().catch(e=>notify(e.message))
  $('query').focus()
  return search()
}

// Only task thread titles carry a server-generated round suffix.
function threadName(room){
  return room.kind==='task'?room.title.replace(/ · 第 (\d+) 轮$/,tr(' · 第 $1 轮',' · Round $1')):room.title
}

export function workspace(p,{modal,cmd,bind,refresh,field,notify},start){
  const send=(action,args={})=>cmd(p,action,args)
  const title=k=>k==='lead'?tr('主控','Lead'):p.tasks.find(t=>t.id===k)?.name||k
  const names=keys=>keys.map(title).join(tr('、',', '))
  let currentPage=0,archived=['accepted','archived','recorded'].includes(p.phase)
  const drafts={}
  function taskBook(){
    const draft=p.preparing&&p.phase==='active'
    const pending=p.pendingCriteria
    const confirm=draft||pending.length&&p.phase==='active'
    const bans=p.tasks.filter(t=>p.protocol===4&&pending.includes(t.id)&&!t.outputs.inspectionReason&&
      t.subscribed.length&&t.subscribed.every(k=>p.decisions[k].kind==='forbidKey')&&!t.checks.some(r=>'source' in r||'equals' in r))
    const missing=p.tasks.filter(t=>pending.includes(t.id)&&!t.subscribed.length&&(p.assurance==='strict'?!t.checks.some(r=>'equals' in r||'source' in r):['shape','manual'].includes(t.facts.coverage)))
    function missingGoals(t){
      if(p.protocol!==4||!pending.includes(t.id)||(p.assurance!=='strict'&&!t.targets.length))return []
      return t.checks.map((rule,n)=>({rule,n})).filter(({n})=>!t.targets.some(g=>g.rules.includes(n+1)))
    }
    function goals(t,i){
      const expect=(n,j)=>field('expect'+i+'_'+n,tr('独立填写预期 JSON，含 kind 和 rule。已登记 unit、consumer 时也须填写。请按原文核对文件、字段、类型和取值。','Enter the expected JSON independently. Include kind and rule, plus unit and consumer if registered. Check the file, fields, types and values against the original request.'),drafts[t.id]?.expectations?.[j]?.spec||'',4,24576)
      const rows=(t.targets||[]).map((g,j)=>'<p>'+safe(g.id)+' · '+safe(g.basis)+' · '+safe([g.unit,g.consumer].filter(Boolean).join(' / '))+' '+(g.rules.length?tr('检查 ','Check ')+g.rules.join(tr('、',', ')):tr('缺少对应检查，不能确认','Add the matching check before confirming'))+'</p><pre>'+safe(JSON.stringify(g.rule))+'</pre>'+
        (confirm&&pending.includes(t.id)?expect('g'+j,j):'')).join('')
      const ask=missingGoals(t).map(({rule,n},j)=>'<pre>'+safe(JSON.stringify(rule))+'</pre>'+
        field('goal'+i+'_'+n,tr('检查 ','Check ')+(n+1)+tr(' · 请填写对应的业务要求和依据。若字段或预期不符，请先调整任务书。',' · Enter the requirement and its source. Update the brief first if any fields or expected values differ.'),drafts[t.id]?.targets?.[j]?.basis||'',2,240)+
        expect(n,t.targets.length+j)).join('')
      const help='<p>'+tr('原文仅供核对。value 核实具体值或来源，shape 仅核实结构，不能证明取值。未登记的要求无法机验。','Use the original request for reference. A value check verifies a value or its source. A shape check only verifies structure. Automated checks cover registered requirements only.')+'</p>'+
        '<pre>{"kind":"value","rule":{"file":"work/data.json","keys":["count"],"type":"integer","equals":5}}</pre>'
      return rows||ask?'<b>'+tr('关键要求与检查','Key requirements and checks')+'</b>'+help+rows+ask:''
    }
    function map(t,i){
      if(!p.assurance)return ''
      const item='<p class="tiny">'+tr('执行人 ','Assigned to ')+safe(t.assignee)+tr(' · 资源 ',' · Resource ')+safe(t.resource)+'</p>'
      if(t.criteria)return item+'<p>'+tr('正例 · ','Pass · ')+safe(t.criteria.positive)+'<br>'+tr('反例 · ','Fail · ')+safe(t.criteria.negative)+'</p>'
      if(!confirm)return item
      return item+field('positive'+i,tr('正例 · 这项交付要产生什么结果','Pass example · What should this task produce?'),drafts[t.id]?.positive||'',2,240)+
        field('negative'+i,tr('反例 · 哪种结果不能放行','Fail example · What should be rejected?'),drafts[t.id]?.negative||'',2,240)
    }
    function collect(){
      p.tasks.forEach((t,i)=>{
        if(!pending.includes(t.id))return
        drafts[t.id]={positive:$('positive'+i).value.trim(),negative:$('negative'+i).value.trim()}
        const expectations=(t.targets||[]).map((g,j)=>({id:g.id,spec:$('expect'+i+'_g'+j).value.trim()}))
        const extra=missingGoals(t).map(({rule,n})=>{
          let id='goal'+(n+1)
          while(t.targets.some(g=>g.id===id))id+='x'
          expectations.push({id,spec:$('expect'+i+'_'+n).value.trim()})
          return {id,rule,basis:$('goal'+i+'_'+n).value.trim()}
        })
        if(expectations.length)drafts[t.id].expectations=expectations
        if(extra.length)drafts[t.id].targets=extra
      })
    }
    modal('<h2>'+(confirm?tr('确认任务书','Confirm brief'):tr('任务书与素材','Brief and files'))+'</h2>'+
      (p.prior?'<p>'+tr('上阶段 · ','Previous stage · ')+safe(p.prior.name)+' · v'+p.prior.version+'</p><pre>'+safe(p.prior.candidate)+'</pre>':'')+
      (p.origin?'<b>'+(p.originSource==='goal'?tr('需求依据 · 取自项目目标','Requirements from the project goal'):tr('原始需求','Original request'))+'</b><p>'+safe(p.origin)+'</p><b>'+tr('项目目标','Project goal')+'</b>':'')+'<p>'+safe(p.goal)+'</p><div class="note"><b>'+tr('通过条件','Pass criteria')+'</b><p>'+safe(p.accept)+'</p><b>'+tr('必须拒绝','Reject if')+'</b><p>'+safe(p.avoid)+'</p></div>'+
      (p.baselineHash?'<p class="tiny">'+tr('任务书 SHA-256 · 可另行保存供外部复核','Brief SHA-256 · Save a copy for independent verification')+'</p><pre>'+safe(p.baselineHash)+'</pre>':'')+
      (bans.length?'<p class="note fail">'+safe(bans.map(t=>t.name).join(tr('、',', ')))+tr(' 仅有禁令。请添加正向比对，或在项目配置中明确纯检查用途和必需文件。',' only checks for prohibited content. Add a positive check or specify why only this check is needed and which files are required in the project settings.')+'</p>':'')+
      (missing.length?'<p class="note">'+safe(missing.map(t=>t.name).join(tr('、',', ')))+tr(' 还缺少验收依据。',' needs review criteria. ')+(p.assurance==='strict'?tr('请先在「协作与决策」中添加验收条件。','Add criteria under Team decisions first.'):tr('允许开工，交付后必须填写正反例实测。','Work can start. Record results for both pass and fail examples after delivery.'))+'</p>':'')+
      p.tasks.map((t,i)=>'<div class="task"><h3>'+safe(t.name)+'</h3><p>'+safe(t.task)+'</p><div class="tiny">'+safe(t.deps.length?tr('前置 · ','Requires · ')+names(t.deps):tr('可独立执行','Can run independently'))+' · '+safe(t.business)+' · '+t.checks.length+tr(' 项规则',t.checks.length===1?' rule':' rules')+'</div>'+
        (t.subscribed.length?'<p>'+t.subscribed.map(k=>safe(k)+' · '+safe(p.decisions[k].value)+' · '+(t.requirements?.[k]?.covered===false?tr('缺少关联检查','Missing linked check'):safe(({manual:tr(`由 ${p.decisions[k].reviewer||''} 核对`,`Reviewer · ${p.decisions[k].reviewer||''}`),forbidKey:tr('检查全部 JSON','Check all JSON files'),value:tr('规则 ','Rule ')+(t.requirements?.[k]?.rules||[]).join(tr('、',', '))})[p.decisions[k].kind]||tr('历史记录','Earlier record')))).join('<br>')+'</p>':'')+
        (t.outputs?.required.length?'<p class="tiny">'+tr('必需文件 · ','Required files · ')+safe(t.outputs.required.join(tr('、',', ')))+'</p>':'')+
        (t.outputs?.inspectionReason?'<p>'+tr('仅检查禁令 · ','Prohibited content only · ')+safe(t.outputs.inspectionReason)+'</p>':'')+
        (t.checks.length?'<details><summary>'+tr('核对检查条件','Review checks')+'</summary><pre>'+safe(JSON.stringify(t.checks,null,2))+'</pre></details>':'')+
        goals(t,i)+map(t,i)+(t.assets.length?t.assets.map((a,j)=>'<div class="line"><span class="grow tiny">'+safe(a.name)+(a.fromPath?' ← '+safe(a.fromPath):'')+' · '+a.bytes+' B · '+a.sha256.slice(0,12)+'</span>'+(draft?btn('remove'+i+'_'+j,tr('移除','Remove'),'text'):'')+'</div>').join(''):'<div class="tiny">'+tr('无额外素材','No additional files')+'</div>')+
        (draft?'<label class="tiny">'+tr('添加仅交给本席的文件','Add a file for this desk only')+'<input type="file" id="upload'+i+'"></label>'+btn('attach'+i,tr('添加素材','Attach file'),'text')+(p.prior?btn('prior'+i,tr('选用上阶段文件','Use a file from the previous stage'),'text')+'<div id="choosePrior'+i+'"></div>':''):'')+'</div>').join('')+
      (confirm?(draft?'<p>'+tr('每席最多 8 份，每份最多 4 MiB。确认后锁定素材。未添加文件的工位按无需外部素材处理。','Up to 8 files per desk, 4 MiB each. Files are locked after confirmation. Desks without files will work without external materials.')+'</p>':'')+'<label><input type="checkbox" id="ackBook">'+tr(' 已核实需求、素材授权与验收条件',' I checked the requirements, permission to use these files and the review criteria.')+'</label>'+
       btn('freeze',p.runner?tr('确认并开始执行','Confirm and run'):tr('确认并开放领取','Confirm and allow claims'),'primary wide'):'<p class="tiny">'+tr('变更约定与分工请使用「协作与决策」。','Use Team decisions to change agreements and assignments.')+'</p>'))
    if(!confirm)return
    async function update(action,values){
      collect()
      const res=await send(action,values)
      p.ticket=res.ticket
      p.rev=res.rev
      p.tasks.find(t=>t.id===values.id).assets=res.assets
      await refresh(true)
      taskBook()
    }
    p.tasks.forEach((t,i)=>{
      if(!draft)return
      if(p.prior)bind('prior'+i,async()=>{
        const files=await send('priorFiles')
        const keys=Object.keys(files)
        $('choosePrior'+i).innerHTML='<label>'+tr('仅将选中的文件交给本席','Share only the selected file with this desk')+'<select id="path'+i+'">'+
          keys.map((k,j)=>'<option value="'+j+'">'+safe(k)+'</option>').join('')+'</select></label>'+
          field('dest'+i,tr('另存为 · 默认沿用原文件名','Save as · Leave blank to keep the original file name'),'',0,63)+btn('import'+i,tr('确认引用','Use file'),'text')
        bind('import'+i,()=>{
          const path=keys[Number($('path'+i).value)]
          return update('attachPrior',{id:t.id,path,name:$('dest'+i).value.trim()||path.split('/').pop(),sha256:files[path]})
        })
      })
      bind('attach'+i,async()=>{
        const f=$('upload'+i).files[0]
        if(!f||f.size<1||f.size>4194304)throw Error(tr('请选择不超过 4 MiB 的非空文件','Choose a nonempty file up to 4 MiB.'))
        const raw=new Uint8Array(await f.arrayBuffer())
        const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('')
        let body=''
        for(let at=0;at<raw.length;at+=8192)body+=String.fromCharCode(...raw.subarray(at,at+8192))
        await update('attach',{id:t.id,name:f.name,data:btoa(body),sha256:h})
      })
      t.assets.forEach((a,j)=>bind('remove'+i+'_'+j,()=>update('detach',{id:t.id,name:a.name})))
    })
    bind('freeze',async()=>{
      if(!$('ackBook').checked)throw Error(tr('请先核对任务书','Review the brief first.'))
      collect()
      const criteria=JSON.parse(JSON.stringify(drafts))
      for(const row of Object.values(criteria))for(const entry of row.expectations||[]){
        if(!entry.spec)throw Error(tr('请补齐独立业务预期','Enter the expected results independently.'))
        try{JSON.parse(entry.spec)}catch{throw Error(tr('独立预期须为有效的 JSON','Expected results must be valid JSON.'))}
      }
      await send('freeze',{approved:true,ticket:p.ticket,criteria})
      $('dialog').close()
      await refresh(true)
    })
  }
  async function rooms(offset=0){
    currentPage=offset
    const list=await send('rooms',{archived,offset})
    modal('<h2>'+tr('项目会话','Project conversations')+'</h2><p>'+tr('主会话看交付，子会话处理单项工作。群聊按议题分组，历史不会自动带进任务卡。','Use the main conversation for deliveries and separate threads for tasks. Groups are organized by topic. Chat history stays out of task cards unless you add it.')+'</p>'+
      '<div class="actions">'+btn('newGroup',tr('新建讨论组','New group'),'primary')+btn('handoff',tr('换窗交接单','Handoff note'))+btn('scope',archived?tr('进行中','Active'):tr('已归档','Archived'))+btn('reload',tr('刷新','Refresh'),'text')+'</div>'+
      (list.rooms.map((r,i)=>'<button class="roomlink" id="room'+i+'"><b>'+safe(threadName(r))+'</b><span class="tiny">'+
        safe([kind[r.kind],'v'+r.version,r.bot?r.bot+' / '+r.ref:names(r.members),r.count+tr(' 条',r.count===1?' message':' messages')+(r.pending?' · '+r.pending+tr(' 未读',' unread'):'')].join(' · '))+'</span></button>').join('')||'<p>'+tr('这个分类暂无会话。','No conversations in this category.')+'</p>')+pager(null,null,tr(`第 ${1+Math.floor(offset/20)} 页`,`Page ${1+Math.floor(offset/20)}`)))
    $('prev').disabled=!offset;$('after').disabled=!list.more
    $('newGroup').disabled=p.phase!=='active'
    bind('prev',()=>rooms(offset-20));bind('after',()=>rooms(offset+20))
    bind('scope',()=>{archived=!archived;return rooms()})
    bind('reload',()=>rooms(offset))
    list.rooms.forEach((r,i)=>bind('room'+i,()=>open(r.sid)))
    bind('handoff',async()=>{
      const h=await send('handoff')
      modal('<h2>'+tr('换窗交接单','Handoff note')+'</h2><p>'+tr('交给新会话前请核对可分享的业务内容。包含当前任务与约定，未附群聊和文件正文。','Check what you can share before passing this to a new conversation. The note includes current tasks and agreements. Group chats and file contents are excluded.')+'</p>'+
        '<div class="tiny">'+h.bytes+' B · '+h.sha256.slice(0,12)+'</div><pre>'+safe(h.text)+'</pre>'+
        '<div class="actions">'+btn('back',tr('返回','Back'),'text')+btn('copyNote',tr('复制交接单','Copy note'),'primary')+btn('saveNote',tr('下载文本','Download text'))+'</div>')
      bind('back',()=>rooms(currentPage))
      bind('copyNote',async()=>{
        await navigator.clipboard.writeText(h.text)
        $('copyNote').textContent=tr('已复制','Copied')
      })
      bind('saveNote',()=>{
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([h.text],{type:'text/plain;charset=utf-8'}))
        link.download=p.id+'-v'+p.version+'.txt'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),5000)
      })
    })
    bind('newGroup',()=>{
      modal('<h2>'+tr('新建讨论组','New group')+'</h2>'+field('topic',tr('本组要解决的问题','What should this group resolve?'),'',0,48)+'<div class="seats">'+
        p.tasks.map(t=>'<label><input type="checkbox" value="'+safe(t.id)+'">'+safe(t.name)+'</label>').join('')+'</div>'+
        '<p>'+tr('只有主控与所选工位可以查看本组。每组最多 32 条，另开窗口时只带一条交接说明。','Only the lead and selected desks can see this group. Each group holds up to 32 messages. Only one handoff note carries over to the next window.')+'</p>'+
        '<div class="actions">'+btn('back',tr('返回','Back'),'text')+btn('createGroup',tr('创建','Create'),'primary')+'</div>')
      bind('back',()=>rooms())
      bind('createGroup',async()=>{
        const members=[...$('content').querySelectorAll('input:checked')].map(el=>el.value)
        const result=await send('group',{title:$('topic').value,members})
        archived=false;currentPage=0;await open(result.sid)
      })
    })
  }
  async function open(sid,before){
    const data=await send('window',{sid,before})
    const r=data.room
    const active=!r.closed&&p.phase==='active',group=r.kind==='group'&&active
    const full=group&&r.count>=32
    const tasks=(data.tasks||[]).filter(t=>t.thread)
    modal('<h2>'+safe(threadName(r))+'</h2><div class="actions">'+btn('back',tr('会话列表','Conversations'),'text')+
      (r.parent?btn('parent',tr('主会话','Main conversation'),'text'):'')+(r.prior?btn('prior',tr('上个窗口','Previous window'),'text'):'')+btn('newest',tr('看最新','Latest'),'text')+'</div>'+
      '<div class="tiny">'+safe(names(r.members))+' · '+(r.closed?tr('已归档','Archived'):r.kind==='group'?r.count+tr(' / 32 条',' / 32 messages'):tr(`共 ${r.count} 条`,`${r.count} ${r.count===1?'message':'messages'}`))+'</div>'+
      (r.bot?'<div class="note">'+safe(r.bot)+' · '+safe(r.ref)+'</div>':'')+
      (r.carry?'<div class="note">'+tr('上次交接','Previous handoff')+'<p>'+safe(r.carry)+'</p></div>':'')+
      tasks.map((t,i)=>'<button class="roomlink" id="sub'+i+'"><b>'+safe(t.name)+' · '+safe(t.remote&&t.state==='CLAIMED'?t.level:phase[t.state])+'</b><span class="tiny">'+tr('第 ','Round ')+t.turn+tr(' 轮 · ',' · ')+(t.hash?tr('交付 ','Delivered ')+t.hash.slice(0,12):tr('尚未交付','No delivery yet'))+'</span></button>').join('')+
      '<div class="tiny">'+tr('本窗口 ','This window · ')+data.messages.length+tr(' 条 · ',data.messages.length===1?' message · ':' messages · ')+data.bytes+' / '+data.limit+' B</div>'+
      (data.cursor?btn('seen',tr(`标记读至第 ${data.cursor} 条`,`Mark as read through message ${data.cursor}`),'text'):'')+
      (data.older?btn('earlier',tr('更早的消息','Earlier messages'),'text'):'')+
      data.messages.map(m=>'<div class="chatrow"><b>'+safe(title(m.actor)+(m.to?' → '+title(m.to):''))+'</b><span class="tiny"> · '+new Date(m.at).toLocaleTimeString(locale)+'</span><p>'+safe(m.text)+'</p></div>').join('')+
      (active&&!before&&!full?'<label>'+tr('通知对象','Notify')+'<select id="recipient"><option value="">'+tr('当前会话全体','Everyone in this conversation')+'</option>'+r.members.filter(x=>x!=='lead').map(k=>'<option value="'+safe(k)+'">'+safe(title(k))+'</option>').join('')+'</select></label>'+
       field('msg',tr('记录进展或需要澄清的问题','Share progress or ask a question'),'',2,480)+btn('post',tr('记录到会话','Post message'),'primary wide')+'<p class="tiny">'+tr('本会话成员可见。业务约定请另行提交主控批准。','Everyone in this conversation can read this message. Send agreements to the lead for separate approval.')+'</p>':'')+
      (active&&r.kind==='task'&&!r.ref?'<details><summary>'+tr('关联外部 Bot 会话','Link an external bot conversation')+'</summary>'+field('bot',tr('名称','Name'),'',0,48)+field('ref',tr('外部会话编号','External conversation ID'),'',0,96)+btn('link',tr('关联','Link'))+'</details>':'')+
      (group?'<hr><h3>'+(full?tr('本组已满，提炼后继续','Group full. Summarize to continue.'):tr('结束当前讨论','End this discussion'))+'</h3>'+field('carry',tr('交接说明 · 只写结论、未决问题和下一步','Handoff note · Decisions, open questions and next steps only'),'',3,360)+'<div class="actions">'+btn('roll',tr('交接到新窗口','Continue in a new window'))+btn('finish',tr('归档讨论','Archive discussion'),'text')+'</div>':''))
    bind('back',()=>rooms(currentPage))
    bind('newest',()=>open(sid))
    if(data.cursor)bind('seen',async()=>{
      await send('viewed',{sid,seq:data.cursor})
      $('seen').textContent=tr('已标记','Marked as read')
      await refresh(true)
    })
    if(r.parent)bind('parent',()=>open(r.parent))
    if(r.prior)bind('prior',()=>open(r.prior))
    tasks.forEach((t,i)=>bind('sub'+i,()=>open(t.thread)))
    if(data.older)bind('earlier',()=>open(sid,data.messages[0].seq))
    if($('post')){
      const key=nonce()
      bind('post',async()=>{await send('post',{sid,to:$('recipient').value,nonce:key,text:$('msg').value});await open(sid)})
    }
    if($('link'))bind('link',async()=>{await send('bindThread',{sid,bot:$('bot').value,ref:$('ref').value});await open(sid)})
    if(group){
      bind('roll',async()=>open((await send('roll',{sid,count:r.count,carry:$('carry').value})).sid))
      bind('finish',async()=>{await send('closeRoom',{sid,count:r.count});await rooms()})
    }
  }
  return start==='brief'?taskBook():rooms()
}
