// All permissions, selections and stale checks are recomputed by the local service.
export async function inventory({api,modal,esc}){
  const data=await api('/api/inventory')
  const cc=data.ccSwitch
  modal('<h2>本机模型盘点</h2><p>'+esc(data.notice)+'</p>'+(cc?
    '<div class="tiny">启动采样 · '+new Date(data.sampled*1000).toLocaleString()+'</div>'+
    '<h3>本机服务</h3>'+data.local.map(r=>'<p>'+esc(r.service)+' · '+esc(r.models.join('、')||
      (r.status==='listed'?'未列出模型':'未取得模型清单'))+'</p>').join('')+
    '<p class="tiny">缓存目录 · '+esc(data.caches.join('、')||'常见位置未发现')+'</p>'+
    '<h3>CC Switch</h3><p>'+(!cc.installed?'常见位置未发现':cc.status==='ok'?cc.providers+' 条配置':'仅取得部分信息，请核实配置版本')+'</p>'+
    cc.routes.map(r=>'<div class="task"><b>'+esc(r.app)+' · '+esc(r.route)+'</b>'+(r.selected?' · 已选':'')+
      '<p>'+esc(r.models.join('、')||'未写明模型')+'</p></div>').join('')+
    '<h3>近 24 小时有输出的记录</h3>'+cc.recent.map(r=>'<p>'+esc(r.app+' · '+r.model+' · '+r.source)+'<br>'+new Date(r.last*1000).toLocaleString()+'</p>').join('')+
    '<p class="tiny">可调用性须由获准的执行端另做挑战测试。配置不会自动改动。</p>':''))
}

export function desk(p,{modal,bind,cmd,esc,button,refresh,inventory,latest}){
  const d=p.dispatch
  const info=d.routes.map(r=>{
    const proof=d.proofs[r.id]
    const badge=d.live.includes(r.id)?'实测有效':proof?.ok?'实测过期':proof?'未通过':'待实测'
    return '<div class="task"><b>'+esc(r.model)+'</b> · '+badge+
      '<div class="tiny">'+esc(r.id+' / '+r.lane)+(d.reviewer===r.id?' · 方向纠察':'')+'</div>'+
      '<p>'+esc(Object.entries(r.skills).map(([k,v])=>k+' '+v).join(' · '))+'</p>'+
      '<div class="tiny">'+esc(r.source)+'</div></div>'
  }).join('')
  const board=p.tasks.map(t=>{
    const chosen=d.picks.find(r=>r.task===t.id)
    const assigned=t.assignment
    const line=assigned?'本轮 · '+assigned.model:chosen?'可派给 '+chosen.model:d.gates[t.id]
    return '<div class="task"><b>'+esc(t.name)+'</b><p>'+esc((t.direction?.verdict==='hold'?'方向存疑 · '+t.direction.reason+' · ':'')+line)+'</p><div class="tiny">'+
      esc((d.requirements[t.id]?.skills||[]).join(' · '))+'</div></div>'
  }).join('')
  const live=d.live.some(k=>k!==d.reviewer)&&(!d.reviewer||d.live.includes(d.reviewer))
  const confirm=d.confirmed&&live&&!d.testing&&p.phase==='active'
  const actions=d.testing?'<p>正在逐条实测，完成后自动更新。</p>':
    p.phase==='active'?'<label><input type="checkbox" id="routeConsent"> 已核准程序、任务数据范围和调用费用</label>'+
    '<div class="actions">'+button('probeRoutes','实测路由','')+(confirm?button('startDispatch',d.active?'重新核对并授权':'启动持续调度','primary'):'')+'</div>':''
  modal('<h2>调度与方向复核</h2><div class="line">'+button('reloadDesk','刷新','text')+button('inventory','本机模型','text')+'</div>'+
    '<p>'+esc(d.alert||d.activity||(p.phase!=='active'?'本项目已停止派单':d.active?'值守中 · 空闲时每两秒检查一次':'等待授权'))+'</p>'+
    (d.last?'<p class="tiny">上次检查 · '+new Date(d.last).toLocaleTimeString()+'</p>':'')+
    '<p class="tiny">实测验证执行端对本轮请求的响应。模型名由执行端报告，供应商身份和实际用量待核。</p>'+
    '<p>每次实测最多请求 '+d.routes.length+' 条路由，凭据有效 15 分钟。重新实测将停止新派单，需要再次授权。每次授权允许按需补测 '+d.refreshBudget+' 次，当前剩余 '+d.remaining+' 次。</p>'+
    '<p>'+(d.reviewer?'专用纠察路由接收原始需求、目标与标准，每轮派单前和交付后各复核一次。交付摘录最多 2400 字节。可暂缓分派，无法替代验收。':'程序检查方向与版本，需求含义由主控核对。')+'</p>'+
    '<details><summary>核对执行器与模型池摘要</summary><pre>'+esc(d.runner)+'\n'+esc(d.pool)+'</pre></details>'+
    (d.confirmed?'':'<p>确认任务书后才能启动。</p>')+actions+'<h3>任务去向</h3>'+board+'<h3>路由与能力依据</h3>'+info)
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
      if(!document.getElementById('routeConsent').checked)throw Error('请先确认数据授权与用量')
      await cmd(p,action,{approved:true,runner:d.runner,pool:d.pool,ticket:d.ticket})
      if(action==='probeRoutes')await reload()
      else{document.getElementById('dialog').close();await refresh(true)}
    })
  }
}
