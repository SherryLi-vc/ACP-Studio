import {t as tr} from './i18n.js'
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
  }catch{throw Error(tr('暂时连不上天气服务，请稍后再试。','Weather unavailable. Try again later.'))}
  finally{clearTimeout(timer);signal.removeEventListener('abort',relay)}
}
async function locate(prompt){
  if(!navigator.geolocation)throw Error(tr('浏览器不支持定位，请搜索城市。','Location is unavailable in this browser. Search by city instead.'))
  if(!prompt){
    const permission=await navigator.permissions?.query?.({name:'geolocation'}).catch(()=>null)
    if(permission?.state!=='granted')throw Error(tr('需要重新允许定位，或搜索城市。','Allow location again or search by city.'))
  }
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(
    p=>resolve(place(p.coords.latitude,p.coords.longitude,'',true)),
    e=>reject(Error(e.code===1?tr('浏览器未允许定位，可改用城市搜索。','Location access denied. Try searching by city.'):tr('暂时无法定位，请重试或搜索城市。','Location unavailable. Try again or search by city.'))),
    {enableHighAccuracy:false,timeout:11000,maximumAge:300000}))
}
export function weatherControl(before,compact=false){
  const button=document.createElement('button')
  button.className='text climate';button.type='button'
  button.setAttribute('aria-label',tr('窗外天气','Weather outside'))
  button.setAttribute('aria-haspopup','dialog')
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.3 9a5 5 0 1 1 9.9-1.6M9 1V.7M3 3 2 2M1 8h.8M16 2l-1 1"/><path d="M7 20a4.2 4.2 0 1 1 .7-8.3A6.3 6.3 0 0 1 20 13a3.6 3.6 0 0 1-1.6 7Z"/></svg><span></span>'
  before.before(button)
  const dlg=document.createElement('dialog')
  dlg.className='outlook'
  dlg.setAttribute('aria-label',tr('窗外天气','Weather outside'))
  dlg.innerHTML=`<div class="wx-row"><h2>${tr('窗外天气','Weather outside')}</h2><button type="button" class="wx-close" aria-label="${tr('关闭天气窗口','Close weather')}">×</button></div>
    <p class="wx-read"></p><p class="wx-error" role="status"></p>
    <p class="wx-privacy">${tr('天气由 ','Weather by ')}<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>${tr(' 提供，免费接口仅限非商业使用。搜索会发送城市名，定位会发送大致坐标。','. Its free API is for non-commercial use only. City searches send a city name. Location sends approximate coordinates.')}</p>
    <button type="button" class="wx-locate">${tr('使用当前位置','Use my location')}</button>
    <form class="wx-row"><input type="search" aria-label="${tr('城市名','City')}" required minlength="2" maxlength="48" placeholder="${tr('输入城市名','Enter city name')}" autocomplete="off"><button>${tr('搜索城市','Search')}</button></form>
    <div class="wx-options"></div>
    <p class="wx-note">${tr('每 15 分钟更新一次。坐标取到小数点后一位。大致位置和天气保存在这个浏览器里。季节按月份和纬度推算。','Updates every 15 minutes. This browser saves weather and coordinates rounded to one decimal place. The season is estimated from the month and latitude.')}</p>
    <div class="wx-row"><a href="https://open-meteo.com/en/terms" rel="noreferrer" target="_blank">${tr('查看使用条款','Terms of use')}</a><button class="wx-stop" type="button">${tr('关闭并清除','Turn off and clear')}</button></div>`
  document.body.append(dlg)
  const find=s=>dlg.querySelector(s),msg=find('.wx-error'),choices=find('.wx-options')
  let state=stored(),active,attempt=0,revision=0
  function refresh(){
    const v=fresh(state)
    const title=v?state.place.name+' · '+describe(v)+tr(' · 当地 ',' · Local time ')+displayTime(v)
      :state.place?tr('天气尚未更新，显示默认窗景。','Waiting for weather data. Showing the default view.'):tr('尚未开启定位，当前显示默认窗景。','No location selected. Showing the default view.')
    button.title=title
    button.lastChild.textContent=compact?'':v?describe(v):state.place?tr('天气待更新','Pending'):tr('天气','Weather')
    find('.wx-read').textContent=title
    find('.wx-stop').hidden=!state.place&&!active
  }
  function save(s){
    state=s
    try{
      if(s.place)localStorage.setItem(preference,JSON.stringify(s))
      else localStorage.removeItem(preference)
    }catch{msg.textContent=tr('浏览器无法保存设置。请允许本地存储后再试。','Allow local storage to save your settings.')}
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
    return action(p?.gps||!p?tr('正在定位…','Finding your location…'):tr('正在更新天气…','Updating weather…'),async signal=>{
      const city=p&&!p.gps?p:await locate(byUser)
      if(signal.aborted)return
      msg.textContent=tr('正在更新天气…','Updating weather…')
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
    if(query.length<2){msg.textContent=tr('请至少输入两个字。','Enter at least two characters.');return}
    action(tr('正在查找城市…','Searching…'),async signal=>{
      const url='https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:query,language:tr('zh','en'),count:5})
      const list=(await readJSON(url,signal)).results
      if(signal.aborted)return
      if(!list?.length)throw Error(tr('没有找到这个城市，请试试全名或拼音。','City not found. Try its full name or a different spelling.'))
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
