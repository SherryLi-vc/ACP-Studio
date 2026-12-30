import {preference,forecastURL,stored,fresh,current,notifyWeather,describe,displayTime,interval,place} from './weather.js'

async function readJSON(url,signal){
  const timeout=new AbortController()
  const relay=()=>timeout.abort()
  signal.addEventListener('abort',relay)
  const timer=setTimeout(relay,11000)
  try{
    const reply=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
      redirect:'error',signal:timeout.signal})
    if(!reply.ok)throw Error('HTTP '+reply.status)
    return await reply.json()
  }catch{throw Error('暂时连不上天气服务，请稍后再试。')}
  finally{clearTimeout(timer);signal.removeEventListener('abort',relay)}
}
async function locate(prompt){
  if(!navigator.geolocation)throw Error('浏览器不支持定位，请搜索城市。')
  if(!prompt){
    const permission=await navigator.permissions?.query?.({name:'geolocation'}).catch(()=>null)
    if(permission?.state!=='granted')throw Error('需要重新允许定位，或搜索城市。')
  }
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(
    p=>resolve(place(p.coords.latitude,p.coords.longitude,'',true)),
    e=>reject(Error(e.code===1?'浏览器未允许定位，可改用城市搜索。':'暂时无法定位，请重试或搜索城市。')),
    {enableHighAccuracy:false,timeout:11000,maximumAge:300000}))
}
export function weatherControl(before,compact=false){
  const button=document.createElement('button')
  button.className='text climate';button.type='button'
  button.setAttribute('aria-label','窗外天气')
  button.setAttribute('aria-haspopup','dialog')
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.3 9a5 5 0 1 1 9.9-1.6M9 1V.7M3 3 2 2M1 8h.8M16 2l-1 1"/><path d="M7 20a4.2 4.2 0 1 1 .7-8.3A6.3 6.3 0 0 1 20 13a3.6 3.6 0 0 1-1.6 7Z"/></svg><span></span>'
  before.before(button)
  const dlg=document.createElement('dialog')
  dlg.className='outlook'
  dlg.setAttribute('aria-label','窗外天气')
  dlg.innerHTML=`<div class="wx-row"><h2>窗外天气</h2><button type="button" class="wx-close" aria-label="关闭天气窗口">×</button></div>
    <p class="wx-read"></p><p class="wx-error" role="status"></p>
    <p class="wx-privacy">天气由 <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> 提供，免费接口仅限非商业使用。搜索会发送城市名，定位会发送大致坐标。</p>
    <button type="button" class="wx-locate">使用当前位置</button>
    <form class="wx-row"><input type="search" aria-label="城市名" required minlength="2" maxlength="48" placeholder="输入城市名" autocomplete="off"><button>搜索城市</button></form>
    <div class="wx-options"></div>
    <p class="wx-note">每 15 分钟更新一次。坐标取到小数点后一位。大致位置和天气保存在这个浏览器里。季节按月份和纬度推算。</p>
    <div class="wx-row"><a href="https://open-meteo.com/en/terms" rel="noreferrer" target="_blank">查看使用条款</a><button class="wx-stop" type="button">关闭并清除</button></div>`
  document.body.append(dlg)
  const find=s=>dlg.querySelector(s),msg=find('.wx-error'),choices=find('.wx-options')
  let state=stored(),active,attempt=0,revision=0
  function refresh(){
    const v=fresh(state)
    const title=v?state.place.name+' · '+describe(v)+' · 当地 '+displayTime(v)
      :state.place?'天气尚未更新，显示默认窗景。':'尚未开启定位，当前显示默认窗景。'
    button.title=title
    button.lastChild.textContent=compact?'':v?describe(v):state.place?'天气待更新':'天气'
    find('.wx-read').textContent=title
    find('.wx-stop').hidden=!state.place&&!active
  }
  function save(s){
    state=s
    try{
      if(s.place)localStorage.setItem(preference,JSON.stringify(s))
      else localStorage.removeItem(preference)
    }catch{msg.textContent='浏览器无法保存设置。请允许本地存储后再试。'}
    notifyWeather(s)
    refresh()
  }
  function cancel(){revision++;active?.abort();active=null;msg.textContent='';choices.replaceChildren()}
  async function action(text,fn){
    cancel()
    const rev=revision
    active=new AbortController()
    msg.textContent=text;refresh()
    try{await fn(active.signal);if(rev===revision)msg.textContent=''}
    catch(err){if(rev===revision)msg.textContent=err.message}
    finally{if(rev===revision){active=null;refresh()}}
  }
  function sync(p,byUser){
    attempt=Date.now()
    return action(p?.gps||!p?'正在定位…':'正在更新天气…',async signal=>{
      const city=p&&!p.gps?p:await locate(byUser)
      if(signal.aborted)return
      msg.textContent='正在更新天气…'
      const response=await readJSON(forecastURL(city),signal)
      if(signal.aborted)return
      save({place:city,updated:Date.now(),value:current(response,city)})
      if(byUser)dlg.close()
    })
  }
  button.onclick=()=>{refresh();dlg.showModal()}
  find('.wx-close').onclick=()=>dlg.close()
  dlg.onclose=()=>{cancel();find('input').value=''}
  find('.wx-locate').onclick=()=>sync(null,true)
  find('.wx-stop').onclick=()=>{cancel();save({});dlg.close()}
  find('form').onsubmit=e=>{
    e.preventDefault()
    const query=find('input').value.trim()
    if(query.length<2){msg.textContent='请至少输入两个字。';return}
    action('正在查找城市…',async signal=>{
      const url='https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:query,language:'zh',count:5})
      const list=(await readJSON(url,signal)).results
      if(signal.aborted)return
      if(!list?.length)throw Error('没有找到这个城市，请试试全名或拼音。')
      for(const row of list){
        const b=document.createElement('button')
        b.type='button'
        const label=[...new Set([row.name,row.admin1,row.country].filter(Boolean))].join(' · ')
        const p=place(row.latitude,row.longitude,label)
        b.textContent=label;b.onclick=()=>sync(p,true);choices.append(b)
      }
    })
  }
  function tick(){
    if(!state.place||document.hidden)return
    if(state.value&&!fresh(state))save({place:state.place,updated:0})
    if(!active&&!dlg.open&&Date.now()-Math.max(state.updated||0,attempt)>=interval)sync(state.place,false)
  }
  window.addEventListener('storage',e=>{
    if(e.key!==preference&&e.key!==null)return
    cancel();state=stored();refresh()
  })
  document.addEventListener('visibilitychange',tick)
  window.addEventListener('online',()=>{if(!fresh(state))attempt=0;tick()})
  setInterval(tick,30000)
  refresh();tick()
}
