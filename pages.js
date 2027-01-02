import {en,t} from './i18n.js'

export function mountDemo({project},show){
  const $=id=>document.getElementById(id)
  const button=(label,action)=>{
    const el=document.createElement('button')
    el.textContent=label
    el.onclick=action
    return el
  }
  const language=button(en?'中文':'EN',()=>{
    const url=new URL(location.href)
    url.searchParams.set('lang',en?'zh-CN':'en')
    location.replace(url)
  })
  language.id='language'
  $('connect').before(language)
  const modal=document.createElement('dialog')
  modal.id='review'
  modal.setAttribute('aria-labelledby','reviewTitle')
  document.body.append(modal)
  const review=button('',()=>{draw();modal.showModal()})
  review.id='draft'
  document.querySelector('nav').prepend($('tour'),review)
  const initial={...project}
  const key='acp.pages.review.v1'
  let steps=[]
  try{
    const saved=JSON.parse(sessionStorage.getItem(key))
    if(Array.isArray(saved)&&saved.length<=2&&saved.every((x,i)=>Number.isSafeInteger(x.at)&&
      (x.kind==='approve'||(x.kind==='revise'&&!i))))steps=saved
  }catch{}
  const revised=()=>steps[0]?.kind==='revise'
  const approved=()=>steps.at(-1)?.kind==='approve'
  function update(){
    Object.assign(project,initial)
    project.reviews=steps.map(({kind,at})=>{
      const pass=kind==='approve'
      return {id:'review-'+at,at,ref:t('验证码提示','Code error'),type:pass?'handoff':'dispatch',
        src:'atlas',dst:pass?'pixel':'violet',text:pass?
        t('文案已通过，请更新注册页。','Copy approved. Please update the sign-up page.'):
        t('请写明验证码已过期，并告诉用户怎么重试。','Explain that the code expired and how to request another.')}
    }).reverse()
    if(revised())Object.assign(project,{stage:t('复审文案','Second review'),next:t('复审新版提示后交给 Pixel。','Review the revision before handing it to Pixel.')})
    if(approved())Object.assign(project,{step:4,stage:t('小范围试用','Pilot'),done:t('注册提示已通过，已交给 Pixel。','Sign-up copy approved and sent to Pixel.'),next:t('邀请一组用户试用手机注册。','Invite a small group to try mobile sign-up.')})
    review.textContent=approved()?t('已通过','Approved'):revised()?t('复审','Recheck'):t('审稿','Review')
  }
  function decide(kind){
    modal.close()
    if(kind)steps.push({kind,at:Date.now()})
    else steps=[]
    try{sessionStorage.setItem(key,JSON.stringify(steps))}catch{}
    update()
    show(project.reviews[0])
  }
  function draw(){
    const copy=revised()?t('验证码已过期。请点「重新发送」，再输入新验证码。','Your code expired. Tap “Resend” and enter the new code.'):t('验证失败，错误码 410。','Verification failed. Error 410.')
    modal.innerHTML=`
      <small>ACP Studio　/　${t('模拟审稿','Demo review')}</small>
      <h2 id="reviewTitle">${t('注册页 · 验证码提示','Sign-up · Verification code')}</h2>
      <p>${t('你是负责人 Atlas。用户输入了过期的验证码，读完这条提示，能知道下一步该做什么吗？','You’re Atlas, the lead. Someone entered an expired code. Does this message tell them what to do next?')}</p>
      <section><small>Violet　/　v${revised()?2:1}</small><p>${copy}</p></section>
      <p>${approved()?t('已交给 Pixel，项目进入第 4 步。','Sent to Pixel. The project is now at step 4.'):revised()?t('Violet 已补上原因和重试方法。','Violet added the cause and a way to retry.'):t('退回后可查看修改稿。通过后由 Pixel 更新界面。','Send it back to see a revision, or approve it for Pixel to use.')}</p>
      <div></div>
      <a href="https://github.com/SherryLi-vc/ACP-Studio" target="_blank" rel="noopener noreferrer">${t('查看 GitHub 项目 ↗','View on GitHub ↗')}</a>`
    const close=button('×',()=>modal.close())
    close.setAttribute('aria-label',t('关闭','Close'))
    modal.prepend(close)
    const actions=modal.querySelector('div')
    if(!steps.length)actions.append(button(t('退回修改','Request changes'),()=>decide('revise')))
    actions.append(approved()?button(t('重新审稿','Start over'),()=>decide(null)):
      button(t('通过并交接','Approve & hand off'),()=>decide('approve')))
  }
  update()
  if(!steps.length)welcome(button,show,review)
}

// Keep the office visible. Any independent exploration cancels the opening cue.
function welcome(button,show,review){
  const key='acp.pages.welcome.v1'
  try{if(sessionStorage.getItem(key))return}catch{}
  const cue=document.createElement('section')
  cue.id='welcome'
  cue.setAttribute('aria-live','polite')
  const nav=document.querySelector('nav')
  let timer
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const close=()=>{
    clearTimeout(timer)
    cue.remove()
    document.removeEventListener('pointerdown',outside,true)
    document.removeEventListener('keydown',keyboard,true)
    document.removeEventListener('visibilitychange',visibility)
    try{sessionStorage.setItem(key,'1')}catch{}
  }
  function outside(e){if(!cue.contains(e.target))close()}
  function keyboard(e){
    if(e.key==='Escape'||(!cue.contains(e.target)&&e.key!=='Tab'))close()
    else clearTimeout(timer)
  }
  function visibility(){if(document.hidden)close()}
  function present(label,...actions){
    const text=document.createElement('strong')
    text.textContent=label
    const skip=button('×',close)
    skip.setAttribute('aria-label',t('自由探索','Explore freely'))
    cue.replaceChildren(text,...actions,skip)
    nav.before(cue)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',keyboard,true)
    document.addEventListener('visibilitychange',visibility)
  }
  function done({detail}){
    if(detail.manual)return
    present(t('Pixel 收到初稿啦！','Pixel got the draft!'),
      button(t('换到像素田园','Try pixel art'),()=>{
        close()
        const menu=document.querySelector('.look')
        menu.value='pixel'
        menu.dispatchEvent(new Event('change'))
      }),button(t('试试审稿','Review'),()=>{close();review.click()}))
    timer=setTimeout(close,8000)
  }
  function send(){
    close()
    window.addEventListener('intro-end',done,{once:true})
    show({intro:true,type:'handoff',src:'ruby',dst:'pixel',id:'intro',at:Date.now(),
      text:t('Pixel，注册页初稿交给你啦！帮我看看手机上的按钮够不够大。','Pixel, here’s the sign-up draft! Is the button big enough on mobile?')})
  }
  function start(){
    if(document.hidden||document.querySelector('dialog[open],#panel:not([hidden])'))return
    if(document.body.classList.contains('no-webgl')){
      present(t('你是负责人','You’re the lead'),button(t('审第一份稿','Review a draft'),()=>{close();review.click()}))
      return
    }
    present(t('Ruby 的初稿写好了','Ruby’s draft is ready'),button(t('让 Ruby 送给 Pixel →','Send to Pixel →'),send))
    if(!reduced.matches){
      cue.classList.add('countdown')
      timer=setTimeout(()=>{cue.classList.remove('countdown');send()},4000)
    }
  }
  if(document.body.classList.contains('ready'))start()
  else{
    const observer=new MutationObserver(()=>{
      if(!document.body.classList.contains('ready'))return
      observer.disconnect()
      start()
    })
    observer.observe(document.body,{attributes:true,attributeFilter:['class']})
  }
}
