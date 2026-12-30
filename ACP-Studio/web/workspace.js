// Home is a directory. Conversations are selected within one project only.
const $=id=>document.getElementById(id)
const safe=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const btn=(id,label,cls='')=>'<button type="button" class="'+cls+'" id="'+id+'">'+safe(label)+'</button>'
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
const statuses={active:'进行中',done:'已结束',pinned:'置顶',prepare:'待确认',attention:'待处理',ready:'待领取',inflight:'有在途任务',review:'待试用',paused:'暂停',archived:'已终止',recorded:'试用快照',accepted:'已接收'}
const phase={READY:'待领取',BLOCKED:'受阻',CLAIMED:'已领取',RUNNING:'执行中',UNKNOWN:'信号中断',SUBMITTED:'待核对',ACCEPTED:'已核对'}
const kind={group:'讨论组',main:'主会话',task:'任务'}
const pager=(prev,next,text)=>'<div class="line paging">'+btn('prev','上一页','text')+'<span class="grow tiny">'+safe(text)+'</span>'+btn('after','下一页','text')+'</div>'

export function directory({modal,api,bind,go,notify}){
  modal('<h2>项目目录</h2><div class="findbox"><input id="query" type="search" placeholder="搜索项目、编号、标签或目标" aria-label="搜索项目" maxlength="80">'+
    '<select id="filter" aria-label="项目筛选"><option value="">全部项目</option>'+
    ['attention','pinned','inflight','active','review','paused','done'].map(k=>'<option value="'+k+'">'+statuses[k]+'</option>').join('')+
    '</select></div><div id="results" aria-live="polite"></div>')
  const area=$('results')
  let generation=0,timer
  async function search(offset=0){
    const s=++generation
    const query=new URLSearchParams({q:$('query').value,status:$('filter').value,offset})
    const data=await api('/api/catalog?'+query)
    if(!area.isConnected||s!==generation)return
    area.innerHTML='<div class="tiny">'+data.total+' 个项目</div>'+
      (data.items.map((p,i)=>'<div class="project-hit"><button class="roomlink" id="open'+i+'"><b>'+safe(p.name)+'</b><span class="tiny">'+
        safe([p.pinned?'置顶':'',p.tag,statuses[p.status],p.done+' / '+p.total,p.id.slice(-6)].filter(Boolean).join(' · '))+'</span><span class="tiny">'+safe(p.hint)+'</span></button>'+
        btn('mark'+i,'整理','text')+'</div>').join('')||'<p>没有匹配的项目。</p>')+
        pager(null,null,Math.floor(offset/data.limit)+1+' / '+Math.max(1,Math.ceil(data.total/data.limit)))
    data.items.forEach((p,i)=>{
      bind('open'+i,()=>go(p))
      bind('mark'+i,()=>{
        const el=$('mark'+i).closest('.project-hit')
        el.innerHTML='<label>分组标签<input id="tag'+i+'" maxlength="32" value="'+safe(p.tag)+'"></label>'+
          '<label><input type="checkbox" id="pin'+i+'" '+(p.pinned?'checked':'')+'>置顶</label>'+btn('save'+i,'保存','primary')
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

export function workspace(p,{modal,cmd,bind,refresh,field,notify},start){
  const send=(action,args={})=>cmd(p,action,args)
  const title=k=>k==='lead'?'主控':p.tasks.find(t=>t.id===k)?.name||k
  const names=keys=>keys.map(title).join('、')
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
      const expect=(n,j)=>field('expect'+i+'_'+n,'独立填写预期 JSON，含 kind 和 rule。已登记 unit、consumer 时也须填写。请按原文核对文件、字段、类型和取值。',drafts[t.id]?.expectations?.[j]?.spec||'',4,24576)
      const rows=(t.targets||[]).map((g,j)=>'<p>'+safe(g.id)+' · '+safe(g.basis)+' · '+safe([g.unit,g.consumer].filter(Boolean).join(' / '))+' '+(g.rules.length?'检查 '+g.rules.join('、'):'缺少对应检查，不能确认')+'</p><pre>'+safe(JSON.stringify(g.rule))+'</pre>'+
        (confirm&&pending.includes(t.id)?expect('g'+j,j):'')).join('')
      const ask=missingGoals(t).map(({rule,n},j)=>'<pre>'+safe(JSON.stringify(rule))+'</pre>'+
        field('goal'+i+'_'+n,'检查 '+(n+1)+' · 请填写对应的业务要求和依据。若字段或预期不符，请先调整任务书。',drafts[t.id]?.targets?.[j]?.basis||'',2,240)+
        expect(n,t.targets.length+j)).join('')
      const help='<p>原文仅供核对。value 核实具体值或来源，shape 仅核实结构，不能证明取值。未登记的要求无法机验。</p>'+
        '<pre>{"kind":"value","rule":{"file":"work/data.json","keys":["count"],"type":"integer","equals":5}}</pre>'
      return rows||ask?'<b>关键要求与检查</b>'+help+rows+ask:''
    }
    function map(t,i){
      if(!p.assurance)return ''
      const item='<p class="tiny">执行人 '+safe(t.assignee)+' · 资源 '+safe(t.resource)+'</p>'
      if(t.criteria)return item+'<p>正例 · '+safe(t.criteria.positive)+'<br>反例 · '+safe(t.criteria.negative)+'</p>'
      if(!confirm)return item
      return item+field('positive'+i,'正例 · 这项交付要产生什么结果',drafts[t.id]?.positive||'',2,240)+
        field('negative'+i,'反例 · 哪种结果不能放行',drafts[t.id]?.negative||'',2,240)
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
    modal('<h2>'+(confirm?'确认任务书':'任务书与素材')+'</h2>'+
      (p.prior?'<p>上阶段 · '+safe(p.prior.name)+' · v'+p.prior.version+'</p><pre>'+safe(p.prior.candidate)+'</pre>':'')+
      (p.origin?'<b>'+(p.originSource==='goal'?'需求依据 · 取自项目目标':'原始需求')+'</b><p>'+safe(p.origin)+'</p><b>项目目标</b>':'')+'<p>'+safe(p.goal)+'</p><div class="note"><b>通过条件</b><p>'+safe(p.accept)+'</p><b>必须拒绝</b><p>'+safe(p.avoid)+'</p></div>'+
      (p.baselineHash?'<p class="tiny">任务书 SHA-256 · 可另行保存供外部复核</p><pre>'+safe(p.baselineHash)+'</pre>':'')+
      (bans.length?'<p class="note fail">'+safe(bans.map(t=>t.name).join('、'))+' 仅有禁令。请添加正向比对，或在项目配置中明确纯检查用途和必需文件。</p>':'')+
      (missing.length?'<p class="note">'+safe(missing.map(t=>t.name).join('、'))+' 还缺少验收依据。'+(p.assurance==='strict'?'请先在「协作与决策」中添加验收条件。':'允许开工，交付后必须填写正反例实测。')+'</p>':'')+
      p.tasks.map((t,i)=>'<div class="task"><h3>'+safe(t.name)+'</h3><p>'+safe(t.task)+'</p><div class="tiny">'+safe(t.deps.length?'前置 · '+names(t.deps):'可独立执行')+' · '+safe(t.business)+' · '+t.checks.length+' 项规则</div>'+
        (t.subscribed.length?'<p>'+t.subscribed.map(k=>safe(k)+' · '+safe(p.decisions[k].value)+' · '+(t.requirements?.[k]?.covered===false?'缺少关联检查':safe(({manual:'由 '+(p.decisions[k].reviewer||'')+' 核对',forbidKey:'检查全部 JSON',value:'规则 '+(t.requirements?.[k]?.rules||[]).join('、')})[p.decisions[k].kind]||'历史记录'))).join('<br>')+'</p>':'')+
        (t.outputs?.required.length?'<p class="tiny">必需文件 · '+safe(t.outputs.required.join('、'))+'</p>':'')+
        (t.outputs?.inspectionReason?'<p>仅检查禁令 · '+safe(t.outputs.inspectionReason)+'</p>':'')+
        (t.checks.length?'<details><summary>核对检查条件</summary><pre>'+safe(JSON.stringify(t.checks,null,2))+'</pre></details>':'')+
        goals(t,i)+map(t,i)+(t.assets.length?t.assets.map((a,j)=>'<div class="line"><span class="grow tiny">'+safe(a.name)+(a.fromPath?' ← '+safe(a.fromPath):'')+' · '+a.bytes+' B · '+a.sha256.slice(0,12)+'</span>'+(draft?btn('remove'+i+'_'+j,'移除','text'):'')+'</div>').join(''):'<div class="tiny">无额外素材</div>')+
        (draft?'<label class="tiny">添加仅交给本席的文件<input type="file" id="upload'+i+'"></label>'+btn('attach'+i,'添加素材','text')+(p.prior?btn('prior'+i,'选用上阶段文件','text')+'<div id="choosePrior'+i+'"></div>':''):'')+'</div>').join('')+
      (confirm?(draft?'<p>每席最多 8 份，每份最多 4 MiB。确认后锁定素材。未添加文件的工位按无需外部素材处理。</p>':'')+'<label><input type="checkbox" id="ackBook"> 已核实需求、素材授权与验收条件</label>'+
       btn('freeze',p.runner?'确认并开始执行':'确认并开放领取','primary wide'):'<p class="tiny">变更约定与分工请使用「协作与决策」。</p>'))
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
        $('choosePrior'+i).innerHTML='<label>仅将选中的文件交给本席<select id="path'+i+'">'+
          keys.map((k,j)=>'<option value="'+j+'">'+safe(k)+'</option>').join('')+'</select></label>'+
          field('dest'+i,'另存为 · 默认沿用原文件名','',0,63)+btn('import'+i,'确认引用','text')
        bind('import'+i,()=>{
          const path=keys[Number($('path'+i).value)]
          return update('attachPrior',{id:t.id,path,name:$('dest'+i).value.trim()||path.split('/').pop(),sha256:files[path]})
        })
      })
      bind('attach'+i,async()=>{
        const f=$('upload'+i).files[0]
        if(!f||f.size<1||f.size>4194304)throw Error('请选择不超过 4 MiB 的非空文件')
        const raw=new Uint8Array(await f.arrayBuffer())
        const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('')
        let body=''
        for(let at=0;at<raw.length;at+=8192)body+=String.fromCharCode(...raw.subarray(at,at+8192))
        await update('attach',{id:t.id,name:f.name,data:btoa(body),sha256:h})
      })
      t.assets.forEach((a,j)=>bind('remove'+i+'_'+j,()=>update('detach',{id:t.id,name:a.name})))
    })
    bind('freeze',async()=>{
      if(!$('ackBook').checked)throw Error('请先核对任务书')
      collect()
      const criteria=JSON.parse(JSON.stringify(drafts))
      for(const row of Object.values(criteria))for(const entry of row.expectations||[]){
        if(!entry.spec)throw Error('请补齐独立业务预期')
        try{JSON.parse(entry.spec)}catch{throw Error('独立预期须为有效的 JSON')}
      }
      await send('freeze',{approved:true,ticket:p.ticket,criteria})
      $('dialog').close()
      await refresh(true)
    })
  }
  async function rooms(offset=0){
    currentPage=offset
    const list=await send('rooms',{archived,offset})
    modal('<h2>项目会话</h2><p>主会话看交付，子会话处理单项工作。群聊按议题分组，历史不会自动带进任务卡。</p>'+
      '<div class="actions">'+btn('newGroup','新建讨论组','primary')+btn('handoff','换窗交接单')+btn('scope',archived?'进行中':'已归档')+btn('reload','刷新','text')+'</div>'+
      (list.rooms.map((r,i)=>'<button class="roomlink" id="room'+i+'"><b>'+safe(r.title)+'</b><span class="tiny">'+
        safe([kind[r.kind],'v'+r.version,r.bot?r.bot+' / '+r.ref:names(r.members),r.count+' 条'+(r.pending?' · '+r.pending+' 未读':'')].join(' · '))+'</span></button>').join('')||'<p>这个分类暂无会话。</p>')+pager(null,null,'第 '+(1+Math.floor(offset/20))+' 页'))
    $('prev').disabled=!offset;$('after').disabled=!list.more
    $('newGroup').disabled=p.phase!=='active'
    bind('prev',()=>rooms(offset-20));bind('after',()=>rooms(offset+20))
    bind('scope',()=>{archived=!archived;return rooms()})
    bind('reload',()=>rooms(offset))
    list.rooms.forEach((r,i)=>bind('room'+i,()=>open(r.sid)))
    bind('handoff',async()=>{
      const h=await send('handoff')
      modal('<h2>换窗交接单</h2><p>交给新会话前请核对可分享的业务内容。包含当前任务与约定，未附群聊和文件正文。</p>'+
        '<div class="tiny">'+h.bytes+' B · '+h.sha256.slice(0,12)+'</div><pre>'+safe(h.text)+'</pre>'+
        '<div class="actions">'+btn('back','返回','text')+btn('copyNote','复制交接单','primary')+btn('saveNote','下载文本')+'</div>')
      bind('back',()=>rooms(currentPage))
      bind('copyNote',async()=>{
        await navigator.clipboard.writeText(h.text)
        $('copyNote').textContent='已复制'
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
      modal('<h2>新建讨论组</h2>'+field('topic','本组要解决的问题','',0,48)+'<div class="seats">'+
        p.tasks.map(t=>'<label><input type="checkbox" value="'+safe(t.id)+'">'+safe(t.name)+'</label>').join('')+'</div>'+
        '<p>只有主控与所选工位可以查看本组。每组最多 32 条，另开窗口时只带一条交接说明。</p>'+
        '<div class="actions">'+btn('back','返回','text')+btn('createGroup','创建','primary')+'</div>')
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
    modal('<h2>'+safe(r.title)+'</h2><div class="actions">'+btn('back','会话列表','text')+
      (r.parent?btn('parent','主会话','text'):'')+(r.prior?btn('prior','上个窗口','text'):'')+btn('newest','看最新','text')+'</div>'+
      '<div class="tiny">'+safe(names(r.members))+' · '+(r.closed?'已归档':r.kind==='group'?r.count+' / 32 条':'共 '+r.count+' 条')+'</div>'+
      (r.bot?'<div class="note">'+safe(r.bot)+' · '+safe(r.ref)+'</div>':'')+
      (r.carry?'<div class="note">上次交接<p>'+safe(r.carry)+'</p></div>':'')+
      tasks.map((t,i)=>'<button class="roomlink" id="sub'+i+'"><b>'+safe(t.name)+' · '+safe(t.remote&&t.state==='CLAIMED'?t.level:phase[t.state])+'</b><span class="tiny">第 '+t.turn+' 轮 · '+(t.hash?'交付 '+t.hash.slice(0,12):'尚未交付')+'</span></button>').join('')+
      '<div class="tiny">本窗口 '+data.messages.length+' 条 · '+data.bytes+' / '+data.limit+' B</div>'+
      (data.cursor?btn('seen','标记读至第 '+data.cursor+' 条','text'):'')+
      (data.older?btn('earlier','更早的消息','text'):'')+
      data.messages.map(m=>'<div class="chatrow"><b>'+safe(title(m.actor)+(m.to?' → '+title(m.to):''))+'</b><span class="tiny"> · '+new Date(m.at).toLocaleTimeString()+'</span><p>'+safe(m.text)+'</p></div>').join('')+
      (active&&!before&&!full?'<label>通知对象<select id="recipient"><option value="">当前会话全体</option>'+r.members.filter(x=>x!=='lead').map(k=>'<option value="'+safe(k)+'">'+safe(title(k))+'</option>').join('')+'</select></label>'+
       field('msg','记录进展或需要澄清的问题','',2,480)+btn('post','记录到会话','primary wide')+'<p class="tiny">本会话成员可见。业务约定请另行提交主控批准。</p>':'')+
      (active&&r.kind==='task'&&!r.ref?'<details><summary>关联外部 Bot 会话</summary>'+field('bot','名称','',0,48)+field('ref','外部会话编号','',0,96)+btn('link','关联')+'</details>':'')+
      (group?'<hr><h3>'+(full?'本组已满，提炼后继续':'结束当前讨论')+'</h3>'+field('carry','交接说明 · 只写结论、未决问题和下一步','',3,360)+'<div class="actions">'+btn('roll','交接到新窗口')+btn('finish','归档讨论','text')+'</div>':''))
    bind('back',()=>rooms(currentPage))
    bind('newest',()=>open(sid))
    if(data.cursor)bind('seen',async()=>{
      await send('viewed',{sid,seq:data.cursor})
      $('seen').textContent='已标记'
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
