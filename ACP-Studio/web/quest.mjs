// Display only. A task is a checkpoint, and a wave groups tasks by dependency depth.
const colors=['#f6a641','#68e0d1','#c09aff','#86b7ff','#ff8994']
function specialty(label){
  if(/test|qa|review|测试|审|验证|验收|监督|质量/i.test(label))return 3
  if(/设计|文案|分析|design|research|前端|视觉|front|\bui\b/i.test(label))return 2
  if(/文档|docs|writer|搜索|search/i.test(label))return 4
  if(/开发|代码|修复|dev|build|工程|code|后端|back/i.test(label))return 1
  if(/规划|调度|plan/i.test(label))return 0
  return 4
}

export function projectView(data){
  const tasks=new Map(data.tasks.map(t=>[t.id,t]))
  const depths=new Map()
  function depth(t){
    if(!depths.has(t.id))depths.set(t.id,1+Math.max(0,...t.deps.map(id=>depth(tasks.get(id)))))
    return depths.get(t.id)
  }
  const stages=data.tasks.map(t=>({...t,wave:depth(t)})).sort((a,b)=>a.wave-b.wave)
  const total=stages.length,count=stages.filter(t=>t.state==='ACCEPTED').length
  const blocked=stages.some(t=>t.state==='BLOCKED')
  const win=total>0&&count===total&&!data.external&&data.candidate&&['review','accepted'].includes(data.phase)
  const roster=data.agents.map(a=>{
    const task=tasks.get(a.id),leader=a.id===data.lead
    const k=leader?0:a.id==='audit'?3:specialty([a.post,a.role,a.name].filter(Boolean).join(' '))
    const skills=(a.skills||[]).join(' · '),mcp=(a.mcp||[]).join(' · ')
    return {...a,k,skills,mcp,spell:skills?specialty(skills):k,leader,
      active:a.state==='running'&&(!task||task.state==='RUNNING'),task}
  })
  const party=[...roster].sort((a,b)=>Number(b.leader)-Number(a.leader)||Number(b.active)-Number(a.active))
  const wave=stages.find(t=>t.state!=='ACCEPTED')?.wave||0
  return {total,count,wave,progress:total?count/total:0,win,stages,roster,party,blocked,
    halt:data.phase!=='active'||!party.some(a=>a.active)}
}

const style=`*{box-sizing:border-box}dialog{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:0;overflow:auto;background:radial-gradient(ellipse at 60% 15%,#23315a,transparent 62%),#0b1021;color:#f4f4fb;font:15px/1.5 system-ui,"Microsoft YaHei",sans-serif}
main{margin:auto;width:min(1130px,95%);padding:22px 0 42px}header,.row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header{font-weight:850;letter-spacing:2px;margin-bottom:16px}
em,small{font:700 12px/1.55 monospace;letter-spacing:1px;color:#b5c3e4;font-style:normal}em{color:#ffc976}
button{color:inherit;font:inherit;font-weight:700;cursor:pointer;border:1px solid #455378;border-radius:9px;background:#202d4c;padding:10px 17px}
button:hover,button:focus-visible,button.on{border-color:#ffcf77;background:#314267;outline:0}
.gold{background:#ffd47c;color:#2c1d25;border-color:#ffdda0;box-shadow:0 3px #b77142}.gold:hover{background:#ffeab9}
h1,h2,p{margin:0}h1{font-size:clamp(28px,4vw,48px);letter-spacing:2px}h2{font-size:23px}
p{color:#c1cde7;font-size:14px}section{padding:16px 20px;background:#141e36;border:1px solid #344468;border-radius:14px;margin:12px 0}
canvas,img{width:100%;display:block}canvas{image-rendering:pixelated}
#arena{border:2px solid #657598;border-radius:12px;overflow:hidden;position:relative;background:#162440}
#map{display:flex;justify-content:space-between;align-items:center;gap:6px;overflow:auto;padding:8px 1px}
#map button{min-width:96px;flex:1;padding:8px 4px;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.done{color:#7de3bf}#map .on{color:#ffdb90;border-color:#ffcf77}
.team{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:10px}
.team button{display:flex;align-items:center;text-align:left;gap:12px;min-width:0;padding:12px}
.team span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.team canvas{width:53px}

@media(max-width:650px){.team{grid-template-columns:1fr 1fr}.team button{display:block;padding:8px}.team canvas{width:36px;float:left}.team span{display:block;white-space:normal;overflow-wrap:anywhere}section{padding:12px}header{letter-spacing:0}button{padding:8px 11px}}
#detail{overflow-wrap:anywhere} #team small{letter-spacing:0} #team span{flex:1}
#map button{flex-shrink:0} #map button:focus-visible{outline:2px solid white}
dialog::backdrop{background:#090f20}button[aria-pressed=true]{border-color:#ffda87}
`
function sprite(c,x,y,k,unit=1){
 c.save();c.translate(Math.round(x),Math.round(y));c.scale(unit,unit)
 let col=colors[k],ink='#1d1936'
 function r(a,b,w,h,f){c.fillStyle=f;c.fillRect(a,b,w,h)}
 r(-5,-5,4,5,ink);r(1,-5,4,5,ink);r(-6,-12,12,9,ink);r(-5,-10,10,5,col)
 r(-7,-21,14,11,ink);r(-5,-23,10,2,ink);r(-6,-20,12,5,col);r(-4,-22,8,4,col)
 r(-2,-15,8,3,'#ffdb9f');r(0,-15,2,3,ink);r(4,-15,1,3,ink)
 r(-6,-11,13,2,'#fff6c4');r(-11,-10,6,3,col);r(-14,-9,4,2,col)
 if(k===0){for(let a of [-6,-1,4])r(a,-26,3,6,'#ffdf6e');r(8,-16,2,11,'#fff9d8');r(6,-7,6,2,col);r(9,-19,1,3,'#fff')}
 if(k===1){r(-7,-16,14,2,'#192e47');r(-6,-12,12,2,'#294259');r(6,-8,7,2,'#acfffa')}
 if(k===2){r(-10,-18,20,3,col);r(-3,-25,7,5,col);r(-1,-28,4,4,col);r(8,-17,2,15,'#ffa268');r(7,-20,4,5,'#fff4a2')}
 if(k===3){r(3,-13,10,10,'#e0ebff');r(5,-12,6,8,'#507cb9');r(7,-10,2,4,col)}
 if(k===4){r(8,-14,2,11,col);r(10,-12,2,7,'#fff1c2')}
 c.restore()
}
export function paint(c,t,{progress,win:clear,halt,blocked,wave,total,party,finish}){
 const r=(x,y,w,h,f)=>{c.fillStyle=f;c.fillRect(Math.round(x),Math.round(y),w,h)},pi=Math.PI
 let seed=8437;function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 let g=c.createLinearGradient(0,0,0,150)
 ;['#49478d','#bd709f','#ffad81','#ffd78c'].forEach((f,i)=>g.addColorStop(i/3,f));r(0,0,520,200,g)
 for(let i=0;i<66;i++)r(rand()*520,rand()*70,1,1,'#ffdbb7')
 for(let y=-33;y<=33;y++){let w=Math.floor(Math.sqrt(1089-y*y));r(368-w,69+y,w*2,1,'#ffe9ad')}
 for(let i=0;i<17;i++){let x=(rand()*620+t*(2+i%3))%620-80,y=rand()*89;for(let j=0;j<4;j++)r(x+j*10,y+rand()*6,rand()*38+9,2+i%3,'#ffd0b18a')}
 for(let l=0;l<3;l++)for(let x=0;x<520;x+=2){
 let y=94+l*17+Math.sin(x/34+l*2)*13+Math.sin(x/12)*5+Math.cos(x/7)*3+rand()*3
 r(x,y,2,65,['#a2658f','#694f86','#3a3769'][l])}
 r(0,131,520,35,'#695d9e');for(let i=0;i<240;i++)r(rand()*520,132+rand()*31,rand()*11+1,1,i%3?'#968cbc':'#ffb5a1')
 for(let [x,y] of [[31,75],[60,108],[440,89],[485,57],[502,81]]){
 r(x,y,18,94,'#3c315d');r(x-3,y,24,4,'#211f44');for(let a=0;a<3;a++)r(x+a*7-1,y-4,5,6,'#29274d')
 for(let a=0;a<3;a++)r(x+6,y+10+a*17,3,7,'#ffcd7d')}
 for(let i=0;i<29;i++){let x=rand()*520,h=10+rand()*50;if(x>92&&x<438)continue;for(let a=0;a<h;a+=3)r(x-a/4,155-h+a,a/2+2,4,'#202343')}
 r(0,158,520,42,'#1e1b38');for(let x=0;x<520;x+=4){r(x,154,4,5,'#65af87');r(x,154,4,2,'#c4e486');r(x,159,4,rand()*7,'#744456');if(rand()<.25)r(x,150,2,5,'#aada84')}
 for(let i=0;i<130;i++)r(rand()*520,163+rand()*34,rand()*13,2,'#352948')
 let cap=68+progress*375
 r(466,77,3,77,'#fff2c1');r(465,74,5,5,'#ffce64')
 for(let i=0;i<17;i++)r(469,80+i,24+Math.round(Math.sin(t*5+i/6)*3)-i/2,1,clear?'#ffb438':'#5d4677')
 if(!clear)for(let i=0;i<6;i++){
 let q=((halt?0:t*.27)+i/6)%1,x=cap+20+(445-cap)*(1-q),y=149-Math.abs(Math.sin(t*4+i))*7,z=i===3?2:1
 if(x>475||progress>=1)continue
 if(q>.91&&!halt){
  for(let a=0;a<8;a++){let angle=a*pi/4;r(x+Math.sin(angle)*(q-.9)*118,y-7+Math.cos(angle)*(q-.9)*118,2,2,'#ffeb93')}
  continue
 }
 if((wave+i)%3===1){for(let a of [-1,1])r(x+a*8*z-2,y-7*z+Math.sin(t*12)*3,5*z,4*z,'#fa8ebb')}
 if((wave+i)%3===2)r(x-z,y-14*z,2*z,7*z,'#ffbd64')
 r(x-5*z,y-7*z,11*z,9*z,'#2a1946');r(x-4*z,y-8*z,9*z,6*z,blocked?'#ff6059':['#9662cb','#d55a86','#6474d9'][wave%3])
 for(let a of [-3,2]){r(x+a*z,y-5*z,z*2,z*2,'#fff691');r(x+a*z*2,y-10*z,2*z,4*z,'#362048')}
 }
 let leap=clear?Math.max(0,Math.min(1,(t-finish)/1.3)):0
 for(let i=Math.min(4,party.length)-1;i>=0;i--){
 let x=cap-i*18,y=154-Math.abs(Math.sin(t*4+i))*(party[i].active?3:1)
 if(i===0&&clear){x+=17*leap;y-=Math.sin(leap*pi)*55+leap*35}
 const k=party[i]?.k??i;sprite(c,x,y,k)
 const equipment=party[i]?.mcp||''
 if(equipment){const f=colors[(Array.from(equipment).reduce((n,a)=>n+a.codePointAt(0),0))%5];r(x-7,y-10,4,5,f);r(x-6,y-9,2,2,'#fff')}
 if(!clear&&!halt&&progress<1&&party[i].active){let q=(t*1.45+i*.25)%1;let a=x+8+q*(cap+45-x),b=y-11-Math.sin(q*pi)*9
 const spell=party[i]?.spell??k
 r(a,b,7,3,colors[spell]);r(a+2,b,4,1,'#fff')
 if(spell===2)r(a+2,b-2,2,7,'#e9ceff')
 if(spell===3)r(a+5,b-2,2,7,'#abf3ff')
 if(spell===0)r(a+4,b-2,2,4,'#ffce68')
 if(spell===1)r(a-3,b,7,1,'#b1f7d9')}
 }
 if(clear)for(let i=0;i<76;i++)r(rand()*520,(rand()*193+t*29)%194,2,4,colors[i%5])
 const n=Math.min(24,Math.max(1,total)),road=x=>181+Math.sin(x*4*pi)*6
 for(let j=0;j<=472;j++)r(24+j,road(j/472),1,3,j/472<=progress?'#ffce78':'#51476e')
 for(let i=0;i<=n;i++){
 let x=24+i*472/n,y=road(i/n)
 r(x-4,y-3,9,10,i/n<=progress?'#ffda83':'#8172a5');r(x-2,y-1,5,6,'#272443')
 if(i/n<=progress)r(x-1,y,3,4,'#6ce7ad')
 }
 const xx=24+472*progress,yy=road(progress)-9+Math.sin(t*4)
 for(let a=0;a<4;a++)r(xx-3+a,yy+a,7-a*2,1,'#fff')

}
export function openQuest(pid,api,currentId,tr){
  const host=document.createElement('div')
  const root=host.attachShadow({mode:'open'})
  const el=id=>root.getElementById(id)
  const jobs=tr(['队长','忍者','法师','坦克','游侠'],['Captain','Ninja','Mage','Tank','Ranger'])
  const moves=tr(['星火斩','风轮刃','奥术弹','护盾冲击','光箭'],['Flare','Gale','Arcane bolt','Shield rush','Light arrow'])
  const weapons=tr(['指挥卷轴','双刃','法杖','塔盾','长弓'],['Scroll','Blades','Staff','Shield','Bow'])
  const labels=tr({
    READY:'准备中',CLAIMED:'已领取',RUNNING:'执行中',SUBMITTED:'待审核',BLOCKED:'阻塞',ACCEPTED:'已通过',
    running:'工作',waiting:'等待',idle:'休息',unknown:'信号未知',
    active:'开发中',paused:'已暂停',archived:'已终止',recorded:'外部试用快照',review:'待试用',accepted:'已验收'
  },{
    READY:'Ready',CLAIMED:'Claimed',RUNNING:'In progress',SUBMITTED:'Awaiting review',BLOCKED:'Blocked',ACCEPTED:'Approved',
    running:'Working',waiting:'Waiting',idle:'Idle',unknown:'Unknown',
    active:'In progress',paused:'Paused',archived:'Archived',recorded:'External snapshot',review:'Review',accepted:'Accepted'
  })
  // No project strings in markup. Captions from workers use textContent only.
  root.innerHTML=`<style>${style}</style>
  <dialog aria-labelledby="heading"><main>
    <header><div id="heading"><em>◆</em> ACP STUDIO　/　${tr('星火远征','Expedition')}</div>
    <button id="back">${tr('返回办公室','Back to office')}</button></header>
    <div class="row"><div><em id="mode"></em><h2 id="title"></h2></div>
    <div class="row"><strong id="ratio"></strong><button id="pause"></button></div></div>
    <div id="map"></div>
    <div id="arena"><canvas id="world" width="520" height="200" aria-label="${tr('任务闯关路线','Project route')}"></canvas></div>
    <section><b id="msg" role="status"></b><p id="hint"></p></section>
    <header>${tr('远征小队','Party')} <small>${tr('选择队员查看技能与装备','Select a member to inspect their loadout')}</small></header>
    <div class="team" id="team"></div><section id="detail"></section>
    <p>${tr('每项已核对的任务推进一格。批次由任务依赖推算。职业按岗位推断，能力由执行端自报。这里不能审批或派单。','Each approved task advances progress. Waves follow dependencies. Classes reflect roles. Loadouts are self-reported. Read-only.')}</p>
  </main></dialog>`
  const dlg=root.querySelector('dialog'),ctx=el('world').getContext('2d')
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches
  let frame,timer,clock=0,prev=0,model=null,selected='',focusTask='',fingerprint='',busy=false,epoch=0
  const nodes=new Map()
  function draw(){
    if(!model)return
    paint(ctx,clock,paused?{...model,finish:clock-2}:model)
  }
  function animate(now){
    if(!dlg.open||paused)return
    if(now-prev>=50){
      clock+=Math.min(.08,(now-prev)/1000)
      prev=now
      draw()
    }
    frame=requestAnimationFrame(animate)
  }
  function motion(){
    cancelAnimationFrame(frame)
    el('pause').textContent=paused?tr('播放动画','Play'):tr('暂停动画','Pause')
    if(!paused)frame=requestAnimationFrame(animate)
    draw()
  }
  function details(){
    const agent=model.roster.find(a=>a.id===selected)||model.roster[0]
    if(!agent)return
    selected=agent.id
    for(const [id,node] of nodes)node.setAttribute('aria-pressed',String(id===selected))
    const task=model.stages.find(t=>t.id===focusTask)
    const extras=[agent.agent||agent.script,agent.model,agent.task&&labels[agent.task.state]]
    el('hint').textContent=task?[task.name,labels[task.state],tr('轮次 ','Turn ')+task.turn,
      task.deps.length?tr('前置 ','After ')+task.deps.map(id=>model.stages.find(t=>t.id===id)?.name).join(' / '):''].filter(Boolean).join(' · '):''
    el('detail').textContent=[jobs[agent.k],agent.name,...extras,
      agent.skills?moves[agent.spell]+' · Skill '+agent.skills:tr('Skill 未上报','No Skill report'),
      agent.mcp?weapons[agent.k]+' · MCP '+agent.mcp:tr('MCP 未上报','No MCP report')].filter(Boolean).join('　/　')
  }
  function render(data){
    const old=model
    model=projectView(data)
    model.finish=old?.win&&model.win?old.finish:clock
    const {stages,roster,count,total,win,blocked}=model
    const first=stages.find(t=>t.state!=='ACCEPTED')
    el('title').textContent=data.name
    el('mode').textContent='V'+data.version+' / '+labels[data.phase]
    el('ratio').textContent=count+' / '+total+'　'+Math.floor(model.progress*100)+'%'
    el('msg').textContent=win?(data.phase==='accepted'?tr('已验收 · 远征完成','Accepted · complete'):tr('抵达旗塔 · 可交付 UAT','Flag reached · ready for UAT')):
      data.phase!=='active'?labels[data.phase]:blocked?tr('部分任务阻塞，请返回办公室核对','Blocked tasks · check the office'):
      first?tr('第 ','Wave ')+first.wave+tr(' 批 · ',' · ')+first.name:
      tr('等待当前验收包','Awaiting candidate')
    if(!selected)selected=first?.id||data.lead
    if(!focusTask||!stages.some(t=>t.id===focusTask))focusTask=first?.id||stages[0]?.id
    const map=el('map'),scroll=map.scrollLeft
    const focused=root.activeElement?.dataset.task
    map.replaceChildren()
    for(const item of stages){
      const b=document.createElement('button')
      b.dataset.task=item.id
      b.textContent=(item.state==='ACCEPTED'?'✓ ':item.state==='BLOCKED'?'! ':'')+item.wave+' · '+item.name
      b.className=item.state==='ACCEPTED'?'done':item.state==='RUNNING'||item.state==='BLOCKED'?'on':''
      b.title=item.name+' · '+labels[item.state]
      b.onclick=()=>{focusTask=selected=item.id;details()}
      map.append(b)
      if(focused===item.id)b.focus({preventScroll:true})
    }
    map.scrollLeft=scroll
    for(const [id,b] of nodes)if(!roster.some(a=>a.id===id)){b.remove();nodes.delete(id)}
    for(const a of roster){
      let b=nodes.get(a.id)
      if(!b){
        b=document.createElement('button')
        b.onclick=()=>{selected=a.id;focusTask=a.id;details()}
        el('team').append(b);nodes.set(a.id,b)
      }
      const cv=document.createElement('canvas'),name=document.createElement('span'),sub=document.createElement('small')
      cv.width=cv.height=36
      sprite(cv.getContext('2d'),17,32,a.k)
      name.textContent=a.name
      sub.textContent=jobs[a.k]+' · '+labels[a.state]
      name.append(document.createElement('br'),sub)
      b.replaceChildren(cv,name)
    }
    details()
    draw()
  }
  function unavailable(){
    fingerprint=''
    model=null
    ctx.clearRect(0,0,520,200)
    el('mode').textContent=tr('连接中断','Offline')
    el('msg').textContent=tr('等待最新项目状态，已停止演示','Waiting for a fresh snapshot')
    for(const id of ['ratio','hint','detail','team','map'])el(id).replaceChildren()
    nodes.clear()
  }
  async function refresh(){
    if(pid!==currentId()){dlg.close();return}
    if(busy||document.hidden||!dlg.open)return
    busy=true
    const serial=++epoch
    const deadline=setTimeout(()=>{
      if(serial===epoch&&dlg.open){epoch++;busy=false;unavailable()}
    },6000)
    try{
      const data=await api('/api/quest?project='+encodeURIComponent(pid))
      if(!dlg.open||serial!==epoch)return
      if(data.id!==pid||pid!==currentId()){dlg.close();return}
      const signature=JSON.stringify(data)
      if(signature!==fingerprint){render(data);fingerprint=signature}
    }catch{if(dlg.open&&serial===epoch)unavailable()}
    finally{clearTimeout(deadline);if(serial===epoch)busy=false}
  }
  // The office's global project shortcut must not switch the ledger under the dialog.
  dlg.addEventListener('keydown',event=>event.stopPropagation())
  dlg.onclose=()=>{
    epoch++
    clearInterval(timer)
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange',visibility)
    host.remove()
  }
  function visibility(){
    if(document.hidden){epoch++;busy=false;unavailable()}
    else refresh()
  }
  el('back').onclick=()=>dlg.close()
  el('pause').onclick=()=>{paused=!paused;motion()}
  el('msg').textContent=tr('正在读取当前项目…','Reading project…')
  document.body.append(host)
  dlg.showModal()
  motion()
  document.addEventListener('visibilitychange',visibility)
  timer=setInterval(refresh,1500)
  refresh()
}
