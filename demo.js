import {t as tr, en} from './i18n.js'

// English copy is only used by Studio's built-in sample, never external rosters.
export function englishDemo(config){
  const jobs={
    atlas:['Project Lead','list fixes before launch'],
    pixel:['UI Design','enlarge the mobile sign-up button'],
    luna:['Engineering','trace missing verification codes'],
    echo:['Research','find where users drop off'],
    violet:['Editor','simplify the error messages'],
    finn:['Testing','test retries after an invalid code'],
    ruby:['Release','check that rollback works']
  }
  const agents=config.agents.map(agent=>{
    const job=jobs[agent.id]
    if(!job)return agent
    const [role,task]=job
    return {...agent,role,post:role,task,name:agent.id==='finn'?'Sign-up test':agent.name}
  })
  const project=config.project&&{...config.project,
    name:'New sign-up page',stage:'Pre-launch',
    summary:'The team is testing mobile sign-up to find where people get stuck.',
    done:'Desktop users can now sign up with their phone number.',
    next:'Once mobile sign-up works, invite a small group to try it.'}
  return {...config,agents,project}
}

// Synthetic, deterministic timeline. Only used when the public mode is demo.
export function timeline(staff,epoch,project){
  const lead=staff[0]
  const people=staff.slice(1)
  const routes=[]
  people.forEach((a,i)=>{
    const job=a.task||a.role||tr('本轮工作','complete this task')
    const b=people[(i+1)%people.length]
    const report={src:a.id,dst:lead.id,type:'report',text:en?'Ready for review · '+job:'我做完了“'+job+'”这一步。结果在这里，请你过目。'}
    const request={src:lead.id,dst:a.id,type:'dispatch',text:en?'Please '+job+' and report back.':'请你'+job+'，做完了告诉我结果。'}
    const message={src:a.id,dst:b.id,type:'message',text:en?'Could you help me '+job+'?':'我在'+job+'，能一起核对一下吗？'}
    const ref=tr('任务 ','Task ')+String(i+1).padStart(2,'0')
    routes.push({...request,ref},{...report,ref})
    if(b!==a)routes.push({...message,ref,type:i%2?'message':'handoff',
      text:i%2?message.text:tr('这是我整理好的第一版，请你接着核对。','Here is my first draft. Could you review it?')})
  })
  const event=(i,at)=>{
    const offset=i+routes.length-(people.length>1?2:1)
    const item=routes[(offset%routes.length+routes.length)%routes.length]
    return {...item,ref:item.ref+tr(' · 第 ',' · Round ')+(Math.floor(offset/routes.length)+2)+tr(' 轮',''),id:'demo-'+i,at}
  }
  const tick=now=>{
    const phase=Math.floor((now-epoch)/11000)
    const agents=staff.map((m,i)=>{
      const turn=(i+phase*2)%staff.length
      const state=staff.length>2&&turn===staff.length-2?'waiting':turn<Math.max(1,staff.length-2)?'running':'idle'
      const task=state==='running'&&m.task?(en?'Working on · ':m.task.startsWith('我')?'':'我在')+m.task:''
      const line=state==='waiting'?tr('等','Waiting for ')+staff[(i+1)%staff.length].name+tr('确认修改结果',' to review the changes'):task
      return {id:m.id,state,at:now,task:line,tasks:line?[line]:[],model:m.model,source:tr('模拟时间线','Demo timeline')}
    })
    const events=[]
    if(routes.length){
      const cycle=Math.floor((now-epoch+14000)/41000)
      for(let j=cycle;j>cycle-Math.min(routes.length,24);j--)
        events.push(event(j,epoch-14000+j*41000))
    }
    return {agents,events:[...(project?.reviews||[]),...events].sort((a,b)=>b.at-a.at),now,issues:[],project:project?{...project,at:epoch,source:tr('演示项目','Demo project')}:null}
  }
  return tick
}
