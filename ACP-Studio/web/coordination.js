// The server computes every effect and revalidates the approved ticket under lock.
export function coordinate(p,ui){
  const {$,esc,field,button,bind,modal,input,cmd,change,icon}=ui
  const options=(v,label,current)=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(label)+'</option>'
  const tasks=(current)=>p.tasks.map(t=>options(t.id,t.name,current)).join('')
  const valueRules=t=>t.subscribed.filter(k=>!p.decisions[k].kind||p.decisions[k].kind==='value')
  const names=ids=>ids.map(k=>p.tasks.find(t=>t.id===k)?.name||k).join('、')||'无'
  const pick=(selected,except)=>'<div class="seats">'+p.tasks.filter(t=>t.id!==except).map(t=>
     '<label><input type="checkbox" value="'+esc(t.id)+'" '+(selected.includes(t.id)?'checked':'')+'>'+esc(t.name)+'</label>').join('')+'</div>'
  const picked=()=>[...$('content').querySelectorAll('.seats input:checked')].map(x=>x.value)
  const back=()=>button('back','返回','text')
  const sub=(heading,body)=>{
    modal('<h2>'+esc(heading)+'</h2>'+body)
    if($('back'))bind('back',home)
  }
  function preview(patch,reason){
    const explain=patch.decision?patch.decision.id+' · '+patch.decision.value+' · 优先级 '+patch.decision.priority+' · '+names(patch.decision.readers)+
      (patch.decision.scopeReason?' · '+patch.decision.scopeReason:''):
      patch.add?'增加 '+patch.add[0].name+' · '+patch.add[0].task:
      patch.edits?'调整 '+names([patch.edits[0].id])+' · '+(patch.edits[0].task||(patch.edits[0].addRequiredFiles?'追加必需文件 '+patch.edits[0].addRequiredFiles[0]:patch.edits[0].addChecks?'增加验收条件 '+patch.edits[0].addChecks[0].file:'启用入口验证')):'按原交付重新核对'
    return cmd(p,'preview',{patch}).then(plan=>{
      sub('确认影响范围','<p>'+esc(explain)+'</p>'+(patch.edits?.[0].assignee?'<p>执行人 · '+esc(patch.edits[0].assignee)+' · 资源 '+esc(patch.edits[0].resource)+'</p>':'')+'<div class="note">'+esc(reason)+'</div>'+
        '<dl class="impact">'+[['重新执行',plan.rerun],['只需复验',plan.recheck],['保持不变',plan.keep],['等待停机',plan.stop],['新增工位',plan.add]]
          .map(([label,ids])=>'<dt>'+label+'</dt><dd>'+esc(names(ids))+'</dd>').join('')+'</dl>'+
        (plan.intentDiff?'<details open><summary>核对变更依据</summary>'+
          Object.entries(plan.intentDiff).map(([k,row])=>'<p>'+esc(({objective:'目标',modality:'要求或禁止',object:'作用对象',scope:'授权范围',exception:'例外',idle:'空闲规则',value:'内容',priority:'优先级',readers:'涉及工位',owner:'负责人',source:'依据',kind:'方法',rationale:'人工判断理由',scopeReason:'适用范围',reviewer:'核对人'})[k]||k)+' · '+esc(String(row.before??'未设'))+' → '+esc(String(row.after))+'</p>').join('')+'</details>':'')+
        (plan.references?.length||plan.scopeReview?.length||(patch.decision&&Object.hasOwn(p.decisions,patch.decision.id))&&Object.keys(plan.intentDiff||{}).some(k=>['objective','modality','object','exception','scope','idle','priority'].includes(k))?'<div class="note">'+
          (plan.scopeReview?.length?'<p>核对禁令范围 · '+esc(plan.scopeReview.join('、'))+'</p>':'')+
          (plan.references||[]).map(r=>'<p>'+esc(r.file)+' 可能引用 '+esc(names([r.possibleInput]))+'，尚未登记依赖。</p>').join('')+
          '<label><input type="checkbox" id="scopeConfirmed"> 已核实原意、优先级、保留项和未登记的引用</label></div>':'')+
        (plan.extraBudget?'<p>本次新增 '+plan.extraBudget+' 次执行预算。</p>':'')+
        '<p>确认后旧候选失效。在途任务须确认停机。新版任务书中，变更项和受影响的下游须重新确认。</p>'+
        '<div class="actions">'+back()+button('enact','确认调整','primary')+'</div>')
      bind('enact',()=>change(p,'apply',{patch,reason,ticket:plan.ticket,approved:true,scopeConfirmed:!!$('scopeConfirmed')?.checked}))
    })
  }
  function editor(mode,k='',request=null){
    const d=p.decisions[k],t=p.tasks.find(x=>x.id===k)||p.tasks[0]
    const shared=mode==='decision',create=mode==='add',review=mode==='recheck'
    const title=shared?(d?'更新约定':'新增约定'):create?'新增工位':review?'要求复验':'调整分工'
    const taskPick='<label>工位<select id="choose">'+tasks(t.id)+'</select></label>'
    sub(title,(shared?
      (d?'<p>'+esc(k)+' · 第 '+d.version+' 版</p>':field('key','约定编号 · 英文字母开头','',0,48))+
      '<label>验证方法<select id="method" '+(d?'disabled':'')+'>'+[['value','与制品中的值比对'],['forbidKey','禁止 JSON 字段'],['manual','指定人员判断']].map(([id,label])=>options(id,label,d?.kind)).join('')+'</select></label>'+
      field('value','约定内容或禁止的字段名',d?.value||'',2,240)+
      field('priority','优先级 · 1 为最高',d?.priority||1,0,1)+field('sourceText','需求依据',d?.source||p.origin||p.goal,2,600)+
      '<div id="extraMethod"></div>'+'<h3>直接使用的工位</h3>'+pick(d?.readers||[],null)+
      '<div class="tiny">系统会沿依赖关系通知下游。主控负责批准变更。</div>'+
      '<label>协调人<select id="owner">'+options('lead','主控',d?.owner)+tasks(d?.owner)+'</select></label>':
      review?taskPick+'<p>适用于已核对且没有下游的任务，保留文件与执行次数。</p>':
      (create?field('key','工位编号 · 小写英文开头','',0,24)+field('name','名称','',0,16):taskPick)+
      field('work','分工',create?'':t.task,2)+(p.assurance?field('assignee','执行人代号 · 同一执行人在项目内串行',create?'':t.assignee,0,48):'')+field('resource','执行资源 · 相同资源串行',create?'':t.resource,0,48)+
      '<h3>使用哪些上游成果</h3>'+pick(create?[]:t.deps,create?null:t.id))+
      field('whyPlan','调整依据',request?.reason||'',2,200)+
      '<div class="actions">'+back()+button('previewPlan','预览影响','primary')+'</div>')
    if(shared){
      const render=()=>{$('extraMethod').innerHTML=input('method')==='manual'?
        field('reviewer','指定核对人 · 本机记录',d?.reviewer||'',0,48)+field('rationale','为何无法用程序判断',d?.rationale||'',2,200):
        input('method')==='forbidKey'?field('scopeReason','逐层扫描所有 JSON 文件。写明适用范围及排除依据',d?.scopeReason||'',2,200):''}
      $('method').onchange=render
      render()
    }
    if(!shared&&!create&&!review)$('choose').onchange=()=>editor(mode,input('choose'),request)
    bind('previewPlan',()=>{
      const reason=input('whyPlan')
      if(!reason)throw Error('请说明本次调整的依据')
      let patch
      if(shared){
        const decision={id:k||input('key'),kind:input('method'),value:input('value'),priority:Number(input('priority')),
          source:input('sourceText'),readers:picked(),owner:input('owner')}
        for(const key of ['reviewer','rationale','scopeReason'])if($(key))decision[key]=input(key)
        patch={decision}
      }
      else if(review)patch={recheck:[input('choose')]}
      else{
        const id=create?input('key'):input('choose')
        const row={id,task:input('work'),resource:input('resource')||id,deps:picked()}
        if(p.assurance)row.assignee=input('assignee')||id
        patch=create?{add:[{...row,name:input('name')}]}:{edits:[row]}
      }
      if(request)patch.resolve=request.id
      return preview(patch,reason)
    })
  }
  function addRule(id=p.tasks[0].id){
    const t=p.tasks.find(x=>x.id===id)
    const checkReceipt=p.verifier&&!t.probe?'<label><input type="checkbox" id="enableProbe"> 要求已授权程序验证实际入口。仅使用入口验证时保留默认目录</label>':''
    sub('增加验收条件','<label>工位<select id="target">'+tasks(id)+'</select></label>'+
      '<p class="tiny">以下条件会追加到现有规则。已有交付需要重做时，请先查看影响范围。</p>'+
      field('file','交付文件 · 含目录名',t.scope+'/',0,145)+field('keys','JSON 字段 · 用点分隔，整份文件可留空')+
      '<label>类型<select id="type">'+[['integer','整数'],['number','数值'],['string','JSON 字符串'],['boolean','布尔值'],['text','纯文本文件']].map(([k,v])=>options(k,v)).join('')+'</select></label>'+
      '<label>对照方式<select id="compare"><option value="required">必需文件 · 只检查存在且非空</option><option value="type">只检查格式，仍需人工复核</option><option value="equals" selected>指定预期值</option>'+
      (t.deps.length?'<option value="source">对照上游文件</option>':'')+
      (valueRules(t).length?'<option value="decision">与共同约定一致</option>':'')+'</select></label><div id="compareFields"></div>'+
      '<label><input id="nonblank" type="checkbox">文本或 JSON 字符串须含非空白字符</label>'+
      checkReceipt+field('whyPlan','检查依据','',2,200)+'<div class="actions">'+back()+button('previewPlan','预览影响','primary')+'</div>')
    $('target').onchange=()=>addRule(input('target'))
    $('compare').onchange=()=>{
      const mode=input('compare')
      $('compareFields').innerHTML=mode==='decision'?'<label>文本约定<select id="decisionKey">'+valueRules(t).map(k=>options(k,k)).join('')+'</select></label>':
        mode==='source'?field('sourceFile','上游文件 · 含目录名','',0,145)+field('sourceKeys','上游 JSON 字段')+
         '<div class="split">'+field('factor','乘以','1')+field('den','再除以','1')+'</div>':
         mode==='equals'?field('expected','预期值 · 数值按十进制原文比较','',0,280):''
    }
    $('compare').onchange()
    bind('previewPlan',()=>{
      const reason=input('whyPlan')
      if(!reason)throw Error('请说明检查依据')
      if($('enableProbe')?.checked&&input('file')===t.scope+'/')return preview({edits:[{id,requireProbe:true}]},reason)
      const path=id=>input(id).split('.').filter(Boolean)
      const rule={file:input('file'),keys:path('keys'),type:input('type')}
      const mode=input('compare')
      if(mode==='required'){
        const edit={id,addRequiredFiles:[rule.file]}
        if($('enableProbe')?.checked)edit.requireProbe=true
        return preview({edits:[edit]},reason)
      }
      if(mode==='source'){
        rule.source={file:input('sourceFile'),keys:path('sourceKeys')}
        if(['integer','number'].includes(rule.type)){
          const values=[input('factor'),input('den')]
          if(values.some(x=>! /^-?(0|[1-9]\d{0,9})$/.test(x)))throw Error('比例请填写整数分子和正整数分母')
          rule.ratio=values.map(Number)
        }
      }
      if(mode==='equals'){
        const raw=input('expected')
        if(!raw)throw Error('请填写预期值')
        rule.equals=rule.type==='boolean'?JSON.parse(raw):raw
      }
      if(mode==='decision')rule.decision=input('decisionKey')
      if($('nonblank').checked)rule.nonblank=true
      const edit={id,addChecks:[rule]}
      if($('enableProbe')?.checked)edit.requireProbe=true
      return preview({edits:[edit]},reason)
    })
  }
  function home(){
    const active=['review','active'].includes(p.phase)
    const rows=Object.entries(p.decisions)
    function progress(k){
      const ack=p.acknowledgments[k]
      return ack.pending.length?'待确认版本 · '+names(ack.pending):'全部已确认版本 · '+(ack.elapsed/1000).toFixed(1)+' 秒'
    }
    sub('协作与决策','<p>把跨工位的约定写在这里。每次调整前都能看到哪些工作需要重做。</p>'+
      p.requests.map((r,i)=>'<div class="note"><b>'+esc(names([r.task]))+(r.kind==='dispute'?' 提出异议':' 的建议')+'</b><p>'+esc(r.reason)+'</p>'+
        (active?button('resolve'+i,'处理','text'):'')+'</div>').join('')+
      rows.map(([k,d],i)=>'<div class="task"><div class="line"><b>'+esc(k)+'</b><span class="tiny">第 '+d.version+' 版</span><span class="grow"></span>'+
        (active?button('decision'+i,'更新','text'):'')+'</div><p>'+esc(d.value)+'</p><div class="tiny">优先级 '+esc(d.priority||1)+' · '+esc(({manual:'指定人复核',forbidKey:'禁止字段',value:'制品比对'})[d.kind]||'历史约定')+'<br>'+esc(names(d.readers))+' · 由'+esc(d.owner==='lead'?'主控':names([d.owner]))+'协调<br>'+esc(progress(k))+'</div></div>').join('')+
      (active?'<div class="actions">'+button('newDecision',icon('plus')+'约定','primary')+button('editTask','调整分工','')+
       button('addTask','新增工位','')+button('recheckTask','复验','')+button('addRule','验收条件','')+'</div>':'')+
      (p.changes.length?'<h3>最近调整</h3>'+p.changes.map(c=>'<p>'+esc(c.reason)+'<br><span class="tiny">'+esc(names(c.tasks))+'</span></p>').join(''):'')+
      (p.issues.length?'<h3>纠偏记录</h3>'+p.issues.map(x=>'<p>'+esc(names([x.task]))+' · '+esc(x.reason)+'<br><span class="tiny">'+
         esc(x.state==='SUPERSEDED'?'已替代 · '+x.evidence:x.state==='CLOSED'?'已复验 · '+x.evidence:'未关闭')+'</span></p>').join(''):'')+
      (['active','paused'].includes(p.phase)?button('archive','终止本计划','text'):''))
    if($('archive'))bind('archive',()=>{
      sub('终止本计划','<p>保留历史，撤销所有接入卡。终止后不可重启该计划。</p>'+field('archiveReason','复盘结论','',3,240)+
        '<label><input id="stopAll" type="checkbox"> 全部进程和外部写入均已停止</label><div class="actions">'+back()+button('end','确认终止','danger')+'</div>')
      bind('end',()=>change(p,'archive',{stopped:$('stopAll').checked,reason:input('archiveReason')}))
    })
    if(!active)return
    rows.forEach(([k],i)=>bind('decision'+i,()=>editor('decision',k,p.requests.find(r=>r.decision===k))))
    p.requests.forEach((r,i)=>bind('resolve'+i,()=>editor(r.decision?'decision':'edit',r.decision||r.task,r)))
    bind('newDecision',()=>editor('decision'))
    bind('editTask',()=>editor('edit'))
    bind('addTask',()=>editor('add'))
    bind('addRule',()=>addRule())
    bind('recheckTask',()=>editor('recheck'))
  }
  home()
}
