import {t as tr} from './i18n.js'
// Local to this browser origin. Deliberately independent of projects, credentials and events.
export const preference='acp.outlook.v1'
export const maxAge=60*60*1000,interval=15*60*1000
const names={clear:tr('晴','Clear'),cloud:tr('多云','Cloudy'),overcast:tr('阴','Overcast'),mist:tr('雾','Fog'),rain:tr('雨','Rain'),snow:tr('雪','Snow'),storm:tr('雷雨','Storm')}
const seasons={spring:tr('春','Spring'),summer:tr('夏','Summer'),autumn:tr('秋','Autumn'),winter:tr('冬','Winter'),tropic:tr('热带','Tropical')}
export function seasonAt(lat,month){
  if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isInteger(month)||month<1||month>12)throw Error(tr('位置或日期无效','Invalid location or date'))
  if(Math.abs(lat)<23.44)return 'tropic'
  return ['winter','spring','summer','autumn'][(Math.floor(month%12/3)+(lat<0?2:0))%4]
}
export function condition(code){
  if(!Number.isInteger(code))return
  if(code===0)return 'clear'
  if(code===1||code===2)return 'cloud'
  if(code===3)return 'overcast'
  if([45,48].includes(code))return 'mist'
  if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return 'rain'
  if([71,73,75,77,85,86].includes(code))return 'snow'
  if([95,96,99].includes(code))return 'storm'
}
export function place(lat,lon,name='',gps=false){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error(tr('位置无效','Invalid location'))
  return {lat:Math.round(lat*10)/10,lon:Math.round(lon*10)/10,name:gps?tr('当前位置','Current location'):String(name).slice(0,54),gps:gps===true}
}
export function forecastURL(loc){
  const p=place(loc.lat,loc.lon)
  return 'https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({
    latitude:p.lat,longitude:p.lon,timezone:'auto',timeformat:'unixtime',
    current:'weather_code,temperature_2m,is_day,wind_speed_10m'
  })
}
export function current(data,loc,now=Date.now()){
  const c=data?.current,offset=data?.utc_offset_seconds,weather=condition(c?.weather_code)
  if(!weather||![0,1].includes(c.is_day)||!Number.isFinite(c.temperature_2m)||Math.abs(c.temperature_2m)>100||
    !Number.isInteger(offset)||Math.abs(offset)>50400||!Number.isFinite(c.time))throw Error(tr('天气数据不完整','Incomplete weather data'))
  const at=c.time*1000
  if(at>now+300000||now-at>=maxAge)throw Error(tr('未取得近期天气','No recent weather data'))
  const month=new Date(at+offset*1000).getUTCMonth()+1,season=seasonAt(loc.lat,month)
  return {season,weather,day:c.is_day===1,at,offset,temp:Math.round(c.temperature_2m),
    wind:Number.isFinite(c.wind_speed_10m)?Math.max(0,Math.min(90,c.wind_speed_10m)):0}
}
export function unpack(text){
  try{
    const parsed=JSON.parse(text),p=parsed.place
    if(!p||typeof p.name!=='string')return {}
    const v=parsed.value
    return {place:place(p.lat,p.lon,p.name,p.gps),value:v&&Object.hasOwn(names,v.weather)&&Object.hasOwn(seasons,v.season)
      &&typeof v.day==='boolean'&&[v.at,v.offset,v.temp,v.wind].every(Number.isFinite)?v:null,
      updated:Number.isFinite(parsed.updated)?parsed.updated:0}
  }catch{return {}}
}
export function fresh(state,now=Date.now()){
  const v=state?.value
  return v&&v.at<=now+300000&&now-v.at<maxAge?v:null
}
export function describe(v){return seasons[v.season]+' · '+names[v.weather]+' '+v.temp+'°C'}
export function displayTime(v){return new Date(v.at+v.offset*1000).toISOString().slice(11,16)}
export function stored(){
  try{return unpack(localStorage.getItem(preference))}catch{return {}}
}
let snapshot=fresh(stored())
export const outside=()=>snapshot
export function notifyWeather(state){
  snapshot=fresh(state)
  window.dispatchEvent(new CustomEvent('studio-weather',{detail:snapshot}))
}
if(typeof window!=='undefined')window.addEventListener('storage',e=>{
  if(e.key===preference||e.key===null)notifyWeather(stored())
})
