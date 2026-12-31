import {t as tr} from './room/i18n.js'
// The server computes every effect and revalidates the approved ticket under lock.
export function coordinate(p,ui){
  const {$,esc,field,button,bind,modal,input,cmd,change,icon}=ui
  const options=(v,label,current)=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(label)+'</option>'
  const tasks=(current)=>p.tasks.map(t=>options(t.id,t.name,current)).join('')
  const valueRules=t=>t.subscribed.filter(k=>!p.decisions[k].kind||p.decisions[k].kind==='value')
  const names=ids=>ids.map(k=>p.tasks.find(t=>t.id===k)?.name||k).join(tr('、',', '))||tr('无','None')
  const coordinator=id=>{
    const who=id==='lead'?tr('主控','Lead'):names([id])
    return tr(` · 由${who}协调`,` · Coordinated by ${who}`)
  }
  const pick=(selected,except)=>'<div class="seats">'+p.tasks.filter(t=>t.id!==except).map(t=>
     '<label><input type="checkbox" value="'+esc(t.id)+'" '+(selected.includes(t.id)?'checked':'')+'>'+esc(t.name)+'</label>').join('')+'</div>'
  const picked=()=>[...$('content').querySelectorAll('.seats input:checked')].map(x=>x.value)
  const back=()=>button('back',tr('返回','Back'),'text')
  const sub=(heading,body)=>{
    modal('<h2>'+esc(heading)+'</h2>'+body)
    if($('back'))bind('back',home)
  }
  function preview(patch,reason){
    const explain=patch.decision?patch.decision.id+' · '+patch.decision.value+tr(' · 优先级 ',' · Priority ')+patch.decision.priority+' · '+names(patch.decision.readers)+
      (patch.decision.scopeReason?' · '+patch.decision.scopeReason:''):
      patch.add?tr('增加 ','Add ')+patch.add[0].name+' · '+patch.add[0].task:
      patch.edits?tr('调整 ','Change ')+names([patch.edits[0].id])+' · '+(patch.edits[0].task||(patch.edits[0].addRequiredFiles?tr('追加必需文件 ','Require file ')+patch.edits[0].addRequiredFiles[0]:patch.edits[0].addChecks?tr('增加验收条件 ','Add a check for ')+patch.edits[0].addChecks[0].file:tr('启用入口验证','Enable entry point verification'))):tr('按原交付重新核对','Review the original delivery again')
    return cmd(p,'preview',{patch}).then(plan=>{
      sub(tr('确认影响范围','Review affected tasks'),'<p>'+esc(explain)+'</p>'+(patch.edits?.[0].assignee?'<p>'+tr('执行人 · ','Assigned to · ')+esc(patch.edits[0].assignee)+tr(' · 资源 ',' · Resource ')+esc(patch.edits[0].resource)+'</p>':'')+'<div class="note">'+esc(reason)+'</div>'+
        '<dl class="impact">'+[[tr('重新执行','Run again'),plan.rerun],[tr('只需复验','Review again'),plan.recheck],[tr('保持不变','Unchanged'),plan.keep],[tr('等待停机','Waiting for shutdown'),plan.stop],[tr('新增工位','Add desk'),plan.add]]
          .map(([label,ids])=>'<dt>'+label+'</dt><dd>'+esc(names(ids))+'</dd>').join('')+'</dl>'+
        (plan.intentDiff?'<details open><summary>'+tr('核对变更依据','Review the reason for this change')+'</summary>'+
          Object.entries(plan.intentDiff).map(([k,row])=>'<p>'+esc(({objective:tr('目标','Goal'),modality:tr('要求或禁止','Required or prohibited'),object:tr('作用对象','Applies to'),scope:tr('授权范围','Authorized scope'),exception:tr('例外','Exception'),idle:tr('空闲规则','Idle rule'),value:tr('内容','Content'),priority:tr('优先级','Priority'),readers:tr('涉及工位','Affected desks'),owner:tr('负责人','Owner'),source:tr('依据','Source'),kind:tr('方法','Method'),rationale:tr('人工判断理由','Reason for manual review'),scopeReason:tr('适用范围','Scope'),reviewer:tr('核对人','Reviewer')})[k]||k)+' · '+esc(String(row.before??tr('未设','Not set')))+' → '+esc(String(row.after))+'</p>').join('')+'</details>':'')+
        (plan.references?.length||plan.scopeReview?.length||(patch.decision&&Object.hasOwn(p.decisions,patch.decision.id))&&Object.keys(plan.intentDiff||{}).some(k=>['objective','modality','object','exception','scope','idle','priority'].includes(k))?'<div class="note">'+
          (plan.scopeReview?.length?'<p>'+tr('核对禁令范围 · ','Check where the restriction applies · ')+esc(plan.scopeReview.join(tr('、',', ')))+'</p>':'')+
          (plan.references||[]).map(r=>'<p>'+esc(r.file)+tr(' 可能引用 ',' may refer to ')+esc(names([r.possibleInput]))+tr('，尚未登记依赖。',' without a registered dependency.')+'</p>').join('')+
          '<label><input type="checkbox" id="scopeConfirmed">'+tr(' 已核实原意、优先级、保留项和未登记的引用',' I checked the original intent, priorities, items to keep and unregistered references.')+'</label></div>':'')+
        (plan.extraBudget?'<p>'+tr(`本次新增 ${plan.extraBudget} 次执行预算。`,`Additional runs allowed · ${plan.extraBudget}`)+'</p>':'')+
        '<p>'+tr('确认后旧候选失效。在途任务须确认停机。新版任务书中，变更项和受影响的下游须重新确认。','Confirming invalidates the previous candidate. Confirm that all ongoing tasks have stopped. Reconfirm all changed tasks and their affected dependents in the revised brief.')+'</p>'+
        '<div class="actions">'+back()+button('enact',tr('确认调整','Confirm changes'),'primary')+'</div>')
      bind('enact',()=>change(p,'apply',{patch,reason,ticket:plan.ticket,approved:true,scopeConfirmed:!!$('scopeConfirmed')?.checked}))
    })
  }
  function editor(mode,k='',request=null){
    const d=p.decisions[k],t=p.tasks.find(x=>x.id===k)||p.tasks[0]
    const shared=mode==='decision',create=mode==='add',review=mode==='recheck'
    const title=shared?(d?tr('更新约定','Update agreement'):tr('新增约定','New agreement')):create?tr('新增工位','Add desk'):review?tr('要求复验','Request another review'):tr('调整分工','Edit assignments')
    const taskPick='<label>'+tr('工位','Desk')+'<select id="choose">'+tasks(t.id)+'</select></label>'
    sub(title,(shared?
      (d?'<p>'+esc(k)+tr(` · 第 ${d.version} 版`,` · Version ${d.version}`)+'</p>':field('key',tr('约定编号 · 英文字母开头','Agreement ID · Start with a letter A–Z or a–z'),'',0,48))+
      '<label>'+tr('验证方法','Verification method')+'<select id="method" '+(d?'disabled':'')+'>'+[['value',tr('与制品中的值比对','Compare with a value in the output')],['forbidKey',tr('禁止 JSON 字段','Disallow a JSON field')],['manual',tr('指定人员判断','Assign a reviewer')]].map(([id,label])=>options(id,label,d?.kind)).join('')+'</select></label>'+
      field('value',tr('约定内容或禁止的字段名','Agreement or name of the prohibited field'),d?.value||'',2,240)+
      field('priority',tr('优先级 · 1 为最高','Priority · 1 is highest'),d?.priority||1,0,1)+field('sourceText',tr('需求依据','Source of requirements'),d?.source||p.origin||p.goal,2,600)+
      '<div id="extraMethod"></div>'+'<h3>'+tr('直接使用的工位','Desks that use this directly')+'</h3>'+pick(d?.readers||[],null)+
      '<div class="tiny">'+tr('系统会沿依赖关系通知下游。主控负责批准变更。','Dependent desks will be notified. The lead approves changes.')+'</div>'+
      '<label>'+tr('协调人','Coordinator')+'<select id="owner">'+options('lead',tr('主控','Lead'),d?.owner)+tasks(d?.owner)+'</select></label>':
      review?taskPick+'<p>'+tr('适用于已核对且没有下游的任务，保留文件与执行次数。','For reviewed tasks with no dependents. Files and run counts stay unchanged.')+'</p>':
      (create?field('key',tr('工位编号 · 小写英文开头','Desk ID · Start with a lowercase letter a–z'),'',0,24)+field('name',tr('名称','Name'),'',0,16):taskPick)+
      field('work',tr('分工','Assignment'),create?'':t.task,2)+(p.assurance?field('assignee',tr('执行人代号 · 同一执行人在项目内串行','Assignee ID · Each person runs one task at a time per project'),create?'':t.assignee,0,48):'')+field('resource',tr('执行资源 · 相同资源串行','Resource · Tasks sharing a resource run one at a time'),create?'':t.resource,0,48)+
      '<h3>'+tr('使用哪些上游成果','Which earlier results are needed?')+'</h3>'+pick(create?[]:t.deps,create?null:t.id))+
      field('whyPlan',tr('调整依据','Reason for the change'),request?.reason||'',2,200)+
      '<div class="actions">'+back()+button('previewPlan',tr('预览影响','Preview changes'),'primary')+'</div>')
    if(shared){
      const render=()=>{$('extraMethod').innerHTML=input('method')==='manual'?
        field('reviewer',tr('指定核对人 · 本机记录','Reviewer · Recorded locally'),d?.reviewer||'',0,48)+field('rationale',tr('为何无法用程序判断','Why does this need a person to review it?'),d?.rationale||'',2,200):
        input('method')==='forbidKey'?field('scopeReason',tr('逐层扫描所有 JSON 文件。写明适用范围及排除依据','All JSON files are checked at every level. Describe the scope and any exclusions.'),d?.scopeReason||'',2,200):''}
      $('method').onchange=render
      render()
    }
    if(!shared&&!create&&!review)$('choose').onchange=()=>editor(mode,input('choose'),request)
    bind('previewPlan',()=>{
      const reason=input('whyPlan')
      if(!reason)throw Error(tr('请说明本次调整的依据','Explain why this change is needed.'))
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
    const checkReceipt=p.verifier&&!t.probe?'<label><input type="checkbox" id="enableProbe">'+tr(' 要求已授权程序验证实际入口。仅使用入口验证时保留默认目录',' Have the authorized program test the actual entry point. Keep the default folder to run this check alone.')+'</label>':''
    sub(tr('增加验收条件','Add review criteria'),'<label>'+tr('工位','Desk')+'<select id="target">'+tasks(id)+'</select></label>'+
      '<p class="tiny">'+tr('以下条件会追加到现有规则。已有交付需要重做时，请先查看影响范围。','These checks will be added to the existing rules. Preview the impact first if earlier work needs to be redone.')+'</p>'+
      field('file',tr('交付文件 · 含目录名','Output file · Include the folder'),t.scope+'/',0,145)+field('keys',tr('JSON 字段 · 用点分隔，整份文件可留空','JSON field · Separate keys with dots or leave blank for the whole file'))+
      '<label>'+tr('类型','Type')+'<select id="type">'+[['integer',tr('整数','Integer')],['number',tr('数值','Number')],['string',tr('JSON 字符串','JSON string')],['boolean',tr('布尔值','Boolean')],['text',tr('纯文本文件','Plain text file')]].map(([k,v])=>options(k,v)).join('')+'</select></label>'+
      '<label>'+tr('对照方式','Check')+'<select id="compare"><option value="required">'+tr('必需文件 · 只检查存在且非空','File exists and is not empty')+'</option><option value="type">'+tr('只检查格式，仍需人工复核','Format only · Manual review still required')+'</option><option value="equals" selected>'+tr('指定预期值','Match an expected value')+'</option>'+
      (t.deps.length?'<option value="source">'+tr('对照上游文件','Compare with an earlier file')+'</option>':'')+
      (valueRules(t).length?'<option value="decision">'+tr('与共同约定一致','Match a shared agreement')+'</option>':'')+'</select></label><div id="compareFields"></div>'+
      '<label><input id="nonblank" type="checkbox">'+tr('文本或 JSON 字符串须含非空白字符','Text or JSON strings must include at least one non-space character')+'</label>'+
      checkReceipt+field('whyPlan',tr('检查依据','Reason for this check'),'',2,200)+'<div class="actions">'+back()+button('previewPlan',tr('预览影响','Preview changes'),'primary')+'</div>')
    $('target').onchange=()=>addRule(input('target'))
    $('compare').onchange=()=>{
      const mode=input('compare')
      $('compareFields').innerHTML=mode==='decision'?'<label>'+tr('文本约定','Text agreement')+'<select id="decisionKey">'+valueRules(t).map(k=>options(k,k)).join('')+'</select></label>':
        mode==='source'?field('sourceFile',tr('上游文件 · 含目录名','Earlier file · Include the folder'),'',0,145)+field('sourceKeys',tr('上游 JSON 字段','JSON field in the earlier file'))+
         '<div class="split">'+field('factor',tr('乘以','Multiply by'),'1')+field('den',tr('再除以','Then divide by'),'1')+'</div>':
         mode==='equals'?field('expected',tr('预期值 · 数值按十进制原文比较','Expected value · Numbers are compared as exact decimals'),'',0,280):''
    }
    $('compare').onchange()
    bind('previewPlan',()=>{
      const reason=input('whyPlan')
      if(!reason)throw Error(tr('请说明检查依据','Explain why this check is needed.'))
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
          if(values.some(x=>! /^-?(0|[1-9]\d{0,9})$/.test(x)))throw Error(tr('比例请填写整数分子和正整数分母','Enter an integer numerator and a positive integer denominator.'))
          rule.ratio=values.map(Number)
        }
      }
      if(mode==='equals'){
        const raw=input('expected')
        if(!raw)throw Error(tr('请填写预期值','Enter the expected value.'))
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
      return ack.pending.length?tr('待确认版本 · ','Waiting for version confirmation · ')+names(ack.pending):tr('全部已确认版本 · ','Everyone confirmed this version in ')+(ack.elapsed/1000).toFixed(1)+tr(' 秒',' seconds')
    }
    sub(tr('协作与决策','Team decisions'),'<p>'+tr('把跨工位的约定写在这里。每次调整前都能看到哪些工作需要重做。','Record agreements that affect multiple desks. Preview which tasks must run again before making a change.')+'</p>'+
      p.requests.map((r,i)=>'<div class="note"><b>'+esc(names([r.task]))+(r.kind==='dispute'?tr(' 提出异议',' raised a concern'):tr(' 的建议',' suggested a change'))+'</b><p>'+esc(r.reason)+'</p>'+
        (active?button('resolve'+i,tr('处理','Review'),'text'):'')+'</div>').join('')+
      rows.map(([k,d],i)=>'<div class="task"><div class="line"><b>'+esc(k)+'</b><span class="tiny">'+tr(`第 ${d.version} 版`,`Version ${d.version}`)+'</span><span class="grow"></span>'+
        (active?button('decision'+i,tr('更新','Update'),'text'):'')+'</div><p>'+esc(d.value)+'</p><div class="tiny">'+tr('优先级 ','Priority ')+esc(d.priority||1)+' · '+esc(({manual:tr('指定人复核','Assigned reviewer'),forbidKey:tr('禁止字段','Prohibited field'),value:tr('制品比对','Output comparison')})[d.kind]||tr('历史约定','Earlier agreement'))+'<br>'+esc(names(d.readers))+esc(coordinator(d.owner))+'<br>'+esc(progress(k))+'</div></div>').join('')+
      (active?'<div class="actions">'+button('newDecision',icon('plus')+tr('约定','Agreement'),'primary')+button('editTask',tr('调整分工','Edit assignments'),'')+
       button('addTask',tr('新增工位','Add desk'),'')+button('recheckTask',tr('复验','Review again'),'')+button('addRule',tr('验收条件','Review criteria'),'')+'</div>':'')+
      (p.changes.length?'<h3>'+tr('最近调整','Recent changes')+'</h3>'+p.changes.map(c=>'<p>'+esc(c.reason)+'<br><span class="tiny">'+esc(names(c.tasks))+'</span></p>').join(''):'')+
      (p.issues.length?'<h3>'+tr('纠偏记录','Corrections')+'</h3>'+p.issues.map(x=>'<p>'+esc(names([x.task]))+' · '+esc(x.reason)+'<br><span class="tiny">'+
         esc(x.state==='SUPERSEDED'?tr('已替代 · ','Replaced · ')+x.evidence:x.state==='CLOSED'?tr('已复验 · ','Reviewed again · ')+x.evidence:tr('未关闭','Open'))+'</span></p>').join(''):'')+
      (['active','paused'].includes(p.phase)?button('archive',tr('终止本计划','End this plan'),'text'):''))
    if($('archive'))bind('archive',()=>{
      sub(tr('终止本计划','End this plan'),'<p>'+tr('保留历史，撤销所有接入卡。终止后不可重启该计划。','History will be kept and all access cards revoked. You cannot restart this plan.')+'</p>'+field('archiveReason',tr('复盘结论','Final notes'),'',3,240)+
        '<label><input id="stopAll" type="checkbox">'+tr(' 全部进程和外部写入均已停止',' All processes and external writes have stopped.')+'</label><div class="actions">'+back()+button('end',tr('确认终止','Confirm and end'),'danger')+'</div>')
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
