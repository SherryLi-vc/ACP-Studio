// Synthetic, deterministic timeline. Only used when the public mode is demo.
export function timeline(staff,epoch,project){
  const lead=staff[0]
  const people=staff.slice(1)
  const routes=[]
  people.forEach((a,i)=>{
    const job=a.task||a.role||'本轮工作'
    const b=people[(i+1)%people.length]
    const report={src:a.id,dst:lead.id,type:'report',text:'我做完了“'+job+'”这一步。结果在这里，请你过目。'}
    const request={src:lead.id,dst:a.id,type:'dispatch',text:'请你'+job+'，做完了告诉我结果。'}
    const message={src:a.id,dst:b.id,type:'message',text:'我在'+job+'，能一起核对一下吗？'}
    const ref='任务 '+String(i+1).padStart(2,'0')
    routes.push({...request,ref},{...report,ref})
    if(b!==a)routes.push({...message,ref,type:i%2?'message':'handoff',
      text:i%2?message.text:'这是我整理好的第一版，请你接着核对。'})
  })
  const event=(i,at)=>{
    const offset=i+routes.length-(people.length>1?2:1)
    const item=routes[(offset%routes.length+routes.length)%routes.length]
    return {...item,ref:item.ref+' · 第 '+(Math.floor(offset/routes.length)+2)+' 轮',id:'demo-'+i,at}
  }
  const tick=now=>{
    const phase=Math.floor((now-epoch)/11000)
    const agents=staff.map((m,i)=>{
      const turn=(i+phase*2)%staff.length
      const state=staff.length>2&&turn===staff.length-2?'waiting':turn<Math.max(1,staff.length-2)?'running':'idle'
      const task=state==='running'&&m.task?(m.task.startsWith('我')?'':'我在')+m.task:''
      const line=state==='waiting'?'等'+staff[(i+1)%staff.length].name+'确认修改结果':task
      return {id:m.id,state,at:now,task:line,tasks:line?[line]:[],model:m.model,source:'模拟时间线'}
    })
    const events=[]
    if(routes.length){
      const cycle=Math.floor((now-epoch+14000)/41000)
      for(let j=cycle;j>cycle-Math.min(routes.length,24);j--)
        events.push(event(j,epoch-14000+j*41000))
    }
    return {agents,events,now,issues:[],project:project?{...project,at:epoch,source:'演示项目'}:null}
  }
  return tick
}
