import {t as tr,locale} from './room/i18n.js'
// All permissions, selections and stale checks are recomputed by the local service.
// These legacy services send status text instead of codes. Only match known
// messages in service-owned fields. Model reports and task content stay intact.
const messages=new Map([
  ['未启用盘点','Local model discovery is off.'],
  ['目录与配置仅供发现。近 24 小时的成功记录不能代替当前路由实测。','Folders and settings help find models. Test each route even if it worked within the last 24 hours.'],
  ['等主控确认需求、素材和验收标准','Waiting for the lead to confirm the requirements, files and review criteria'],
  ['项目当前不可领取','Tasks cannot be claimed right now'],
  ['等待确认','Waiting for confirmation'],
  ['已领取或已交付','Claimed or delivered'],
  ['已达执行上限，请主控复盘或拆分任务','Run limit reached. The lead should review or split this task.'],
  ['约定有异议，等主控裁决','Agreement disputed. Waiting for the lead to decide.'],
  ['等待前置成果通过核对','Waiting for earlier results to pass review'],
  ['正在等可用的并发名额','Waiting for a free slot'],
  ['项目方向或版本已变，请重新授权','The project or its version changed. Authorize it again.'],
  ['模型池或执行器已变化','The model pool or runner changed'],
  ['分工缺少能力要求','Required skills are missing'],
  ['任务依据已变，请核对方向并重新授权','Task requirements changed. Review and authorize them again.'],
  ['约定有异议','Agreement disputed'],
  ['无获准的能力匹配','No approved route has the required skills'],
  ['等待可用路由实测','Waiting for a route test'],
  ['共享通道占用中','Shared route in use'],
  ['等待并发名额','Waiting for a free slot'],
  ['暂缓','On hold'],
  ['等纠察席实测通过','Waiting for the reviewer route to pass its test'],
  ['调度检查异常，已停止新派单，请复核项目和模型池','Assignment check failed. New assignments have stopped. Review the project and model pool.'],
  ['池文件已变化，请重新打开并核对','The pool file changed. Reopen it and review the changes.'],
  ['纠察路由实测过期，请重新核验','The reviewer route test expired. Test it again.'],
  ['无有效开发路由，请重新核验','No verified development route. Test again.'],
  ['有分工因方向存疑暂缓，请核对任务去向','Some assignments are on hold. Check the affected tasks.'],
  ['有任务缺少可用的匹配路由','Some tasks lack an available route with the required skills.'],
  ['部分任务依据已变，请核对后重新授权','Some task requirements changed. Review and authorize them again.'],
  ['方向复核未得到有效回执，请主控核实','No valid review response. Ask the lead to check.'],
  ['交付方向复核缺失，请核对路由后重试','Missing delivery review. Check the route and try again.'],
  ['方向存疑，等主控核实','Waiting for the lead to verify the task'],
])
function statusText(value){
  if(!value)return value
  return tr(value,messages.get(value)??value
    .replace(/^正在等执行人 (.+) 结束上一项工作$/,'Waiting for $1 to finish the previous task')
    .replace(/^正在等(.+)释放资源$/,'Waiting for $1 to release resources')
    .replace(/^正在实测 (.+)$/,'Testing $1')
    .replace(/^正在复核(.+)的分工$/,'Reviewing the assignment for $1')
    .replace(/^正在复核(.+)的交付$/,'Reviewing the delivery from $1'))
}

export async function inventory({api,modal,esc}){
  const data=await api('/api/inventory')
  const cc=data.ccSwitch
  modal('<h2>'+tr('本机模型盘点','Local models')+'</h2><p>'+esc(statusText(data.notice))+'</p>'+(cc?
    '<div class="tiny">'+tr('启动采样 · ','Checked at startup · ')+new Date(data.sampled*1000).toLocaleString(locale)+'</div>'+
    '<h3>'+tr('本机服务','Local services')+'</h3>'+data.local.map(r=>'<p>'+esc(r.service)+' · '+esc(r.models.join(tr('、',', '))||
      (r.status==='listed'?tr('未列出模型','No models listed'):tr('未取得模型清单','Could not get a list of models')))+'</p>').join('')+
    '<p class="tiny">'+tr('缓存目录 · ','Cache folders · ')+esc(data.caches.join(tr('、',', '))||tr('常见位置未发现','Not found in the usual locations'))+'</p>'+
    '<h3>CC Switch</h3><p>'+(!cc.installed?tr('常见位置未发现','Not found in the usual locations'):cc.status==='ok'?cc.providers+tr(' 条配置',cc.providers===1?' configuration':' configurations'):tr('仅取得部分信息，请核实配置版本','Partial results. Check the configuration version.'))+'</p>'+
    cc.routes.map(r=>'<div class="task"><b>'+esc(r.app)+' · '+esc(r.route)+'</b>'+(r.selected?tr(' · 已选',' · Selected'):'')+
      '<p>'+esc(r.models.join(tr('、',', '))||tr('未写明模型','No model specified'))+'</p></div>').join('')+
    '<h3>'+tr('近 24 小时有输出的记录','Models with output in the last 24 hours')+'</h3>'+cc.recent.map(r=>'<p>'+esc(r.app+' · '+r.model+' · '+r.source)+'<br>'+new Date(r.last*1000).toLocaleString(locale)+'</p>').join('')+
    '<p class="tiny">'+tr('可调用性须由获准的执行端另做挑战测试。配置不会自动改动。','An authorized runner must test each route before use. Settings stay unchanged.')+'</p>':''))
}

export function desk(p,{modal,bind,cmd,esc,button,refresh,inventory,latest}){
  const d=p.dispatch
  const info=d.routes.map(r=>{
    const proof=d.proofs[r.id]
    const badge=d.live.includes(r.id)?tr('实测有效','Verified'):proof?.ok?tr('实测过期','Test expired'):proof?tr('未通过','Failed'):tr('待实测','Not tested')
    return '<div class="task"><b>'+esc(r.model)+'</b> · '+badge+
      '<div class="tiny">'+esc(r.id+' / '+r.lane)+(d.reviewer===r.id?tr(' · 方向纠察',' · Reviewer'):'')+'</div>'+
      '<p>'+esc(Object.entries(r.skills).map(([k,v])=>k+' '+v).join(' · '))+'</p>'+
      '<div class="tiny">'+esc(r.source)+'</div></div>'
  }).join('')
  const board=p.tasks.map(t=>{
    const chosen=d.picks.find(r=>r.task===t.id)
    const assigned=t.assignment
    const line=assigned?tr('本轮 · ','This round · ')+assigned.model:chosen?tr('可派给 ','Can assign to ')+chosen.model:statusText(d.gates[t.id])
    return '<div class="task"><b>'+esc(t.name)+'</b><p>'+esc((t.direction?.verdict==='hold'?tr('方向存疑 · ','Needs review · ')+t.direction.reason+' · ':'')+line)+'</p><div class="tiny">'+
      esc((d.requirements[t.id]?.skills||[]).join(' · '))+'</div></div>'
  }).join('')
  const live=d.live.some(k=>k!==d.reviewer)&&(!d.reviewer||d.live.includes(d.reviewer))
  const confirm=d.confirmed&&live&&!d.testing&&p.phase==='active'
  const actions=d.testing?'<p>'+tr('正在逐条实测，完成后自动更新。','Testing each route. This view will update when the tests finish.')+'</p>':
    p.phase==='active'?'<label><input type="checkbox" id="routeConsent">'+tr(' 已核准程序、任务数据范围和调用费用',' I approve the programs, the task data they can access and the costs of these calls.')+'</label>'+
    '<div class="actions">'+button('probeRoutes',tr('实测路由','Test routes'),'')+(confirm?button('startDispatch',d.active?tr('重新核对并授权','Review and authorize again'):tr('启动持续调度','Start auto-assignment'),'primary'):'')+'</div>':''
  modal('<h2>'+tr('调度与方向复核','Assignments and review')+'</h2><div class="line">'+button('reloadDesk',tr('刷新','Refresh'),'text')+button('inventory',tr('本机模型','Local models'),'text')+'</div>'+
    '<p>'+esc(statusText(d.alert||d.activity)||(p.phase!=='active'?tr('本项目已停止派单','Assignments have stopped for this project'):d.active?tr('值守中 · 空闲时每两秒检查一次','Monitoring · Checks every two seconds when idle'):tr('等待授权','Waiting for approval')))+'</p>'+
    (d.last?'<p class="tiny">'+tr('上次检查 · ','Last check · ')+new Date(d.last).toLocaleTimeString(locale)+'</p>':'')+
    '<p class="tiny">'+tr('实测验证执行端对本轮请求的响应。模型名由执行端报告，供应商身份和实际用量待核。','A test checks how a runner responds to this request. The runner reports its model name. The provider and actual usage still need verification.')+'</p>'+
    '<p>'+tr('每次实测最多请求 ','Each test can contact up to ')+d.routes.length+tr(' 条路由，凭据有效 15 分钟。重新实测将停止新派单，需要再次授权。每次授权允许按需补测 ',(d.routes.length===1?' route.':' routes.')+' Results are valid for 15 minutes. Retesting stops new assignments until you approve them again. Each approval allows up to ')+d.refreshBudget+tr(' 次，当前剩余 ',(d.refreshBudget===1?' additional test':' additional tests')+' as needed. Remaining tests · ')+d.remaining+tr(' 次。','.')+'</p>'+
    '<p>'+(d.reviewer?tr('专用纠察路由接收原始需求、目标与标准，每轮派单前和交付后各复核一次。交付摘录最多 2400 字节。可暂缓分派，无法替代验收。','A dedicated reviewer receives the original request, goal and criteria before each assignment and after delivery. Delivery excerpts are limited to 2,400 bytes. The reviewer can pause assignments. Final approval is still required.'):tr('程序检查方向与版本，需求含义由主控核对。','The program checks the plan and version. The lead confirms what the requirements mean.'))+'</p>'+
    '<details><summary>'+tr('核对执行器与模型池摘要','Check the runner and model pool fingerprints')+'</summary><pre>'+esc(d.runner)+'\n'+esc(d.pool)+'</pre></details>'+
    (d.confirmed?'':'<p>'+tr('确认任务书后才能启动。','Confirm the brief to begin.')+'</p>')+actions+'<h3>'+tr('任务去向','Task assignments')+'</h3>'+board+'<h3>'+tr('路由与能力依据','Routes and evidence of capabilities')+'</h3>'+info)
  bind('inventory',inventory)
  const reload=async()=>{
    await refresh(true)
    const data=latest()
    if(data?.id!==p.id||!data.dispatch)return
    desk(data,{modal,bind,cmd,esc,button,refresh,inventory,latest})
  }
  bind('reloadDesk',reload)
  if(d.testing){
    const previous=document.getElementById('reloadDesk')
    setTimeout(()=>{
      if(document.getElementById('dialog').open&&document.getElementById('reloadDesk')===previous)previous.click()
    },1000)
  }
  for(const action of ['probeRoutes','startDispatch']){
    if(document.getElementById(action))bind(action,async()=>{
      if(!document.getElementById('routeConsent').checked)throw Error(tr('请先确认数据授权与用量','Confirm data access and usage first.'))
      await cmd(p,action,{approved:true,runner:d.runner,pool:d.pool,ticket:d.ticket})
      if(action==='probeRoutes')await reload()
      else{document.getElementById('dialog').close();await refresh(true)}
    })
  }
}
