export {plan,wallDial,clockAngles,framing} from './floorplan.js'

// Illustration only. Keep the three silhouettes clear over the whole pointer arc.
export const cover = {
  width:16, depth:12, wall:5.05, base:.64,
  yaw:19*Math.PI/180, pitch:30*Math.PI/180, swing:2*Math.PI/180,
  seats:[
    {x:-1.38,y:.42,z:-4,angle:.09,scale:1.1},
    {x:-4.77,y:.015,z:2.32,angle:.31,scale:1.05},
    {x:5.08,y:.015,z:2.00,angle:-.13,scale:1.05}
  ]
}

// Bound the rotated footprint once, so pointer movement never zooms the scene.
export function coverFrame(aspect,pitch=cover.pitch,yaw=cover.yaw){
  const {width,depth,wall,base,swing}=cover
  const a=yaw+swing
  const span=width*Math.cos(a)+depth*Math.sin(a)
  const run=depth*Math.cos(a)+width*Math.sin(a)
  const rise=(wall+base+.14)*Math.cos(pitch)+run*Math.sin(pitch)
  const top=Math.max((span+.64)/aspect,rise+.64)/2
  return {top,right:top*aspect,center:(wall+.07-base)/2}
}
// Stable public IDs. The choice is a local viewing preference, never a project mutation.
import {builtins,compileSkin,parseSkin,serialize} from './skin.js'
import {en,t as tr} from './i18n.js'
// Keep the schema and serialized skins identical across languages.
const englishLooks={
  grove:['Animal Office','Animal coworkers at pale wooden desks'],
  pixel:['Pixel Farm','Tiny farmers, vegetable beds and a windmill'],
  ink:['Spirit Greenhouse','Watercolor spirits in a botanical lab'],
  court:['Imperial Court','Three departments and six ministries share the work'],
  meadow:['Magic Academy','Wizards, floating candles and arched windows'],
  anime:['Anime Studio','A city loft with angled windows and anime characters'],
  toy:['Brick Workshop','Building blocks and jointed figures'],
  studio:['Waterfront Office','Business attire and a view of the waterfront'],
  orbit:['Stick Figures','Ink drawings on graph paper']
}
export const looks=Object.fromEntries(Object.entries(builtins).map(([id,look])=>
  [id,en&&englishLooks[id]?[...englishLooks[id],...look.slice(2)]:look]))
export const skinKey='acp.skin.v1/'
export const skinId=d=>'skin:'+d.id
const profiles=new Map(Object.keys(builtins).map(k=>[k,compileSkin(k)]))
export const entries=new Map()
export const validLook=id=>profiles.has(id)
export const profile=id=>profiles.get(id)||profiles.get('grove')
export const flatLook=id=>profile(id).flat
export function reloadSkins(){
  const fresh=new Map()
  try{
    for(let i=0;i<localStorage.length&&fresh.size<32;i++){
      const k=localStorage.key(i)
      if(!k?.startsWith(skinKey))continue
      const text=localStorage.getItem(k),id='skin:'+k.slice(skinKey.length)
      try{
        const d=entries.has(id)&&JSON.stringify(entries.get(id))===text?entries.get(id):parseSkin(text)
        if(skinId(d)===id)fresh.set(id,d)
      }catch{} // Isolate unreadable files. Keep preferences for future recovery.
    }
  }catch{return}
  for(const id of entries.keys())if(!fresh.has(id)){
    entries.delete(id);profiles.delete(id);delete looks[id]
  }
  for(const [id,d] of fresh)if(entries.get(id)!==d){
    profiles.set(id,compileSkin(d))
    entries.set(id,d)
    looks[id]=[d.name,d.description||looks[d.room][1],...builtins[d.room].slice(2)]
  }
}
export function installSkin(entry,replacing=null){
  const d=parseSkin(serialize(entry)),id=skinId(d)
  reloadSkins()
  const key=skinKey+d.id
  if(!replacing&&entries.size>=32)throw Error(tr('已保存 32 款皮肤，请先导出并移除闲置皮肤。','32 skins saved. Export and remove unused skins first.'))
  if([...entries].some(([k,v])=>k!==id&&v.name===d.name))throw Error(tr('已有同名皮肤，请换个名字。','A skin with that name already exists. Choose a different name.'))
  if(replacing&&skinId(replacing)!==id)throw Error(tr('编辑时不能变更皮肤编号。','The skin ID cannot change during editing.'))
  try{
    const old=localStorage.getItem(key)
    if(replacing?JSON.stringify(parseSkin(old))!==JSON.stringify(replacing):old!=null)throw Error('conflict')
    localStorage.setItem(key,JSON.stringify(d))
  }catch(e){
    if(e.message==='conflict')throw Error(tr('编号冲突或皮肤已更改，请重新打开或另存副本。','ID conflict or skin changed. Reopen or save a copy.'))
    throw Error(tr('本地存储不可用或空间不足，请先导出皮肤。','Local storage unavailable or full. Export the skin first.'))
  }
  reloadSkins()
  return id
}
export function removeSkin(d){
  const key=skinKey+d.id
  if(JSON.stringify(parseSkin(localStorage.getItem(key)))!==JSON.stringify(d))throw Error(tr('皮肤已更改，请重新打开。','Skin changed. Reopen it.'))
  localStorage.removeItem(key)
  reloadSkins()
}
reloadSkins()
export function readLook(scope='home'){
  try{
    for(const key of [scope,'home']){
      const value=localStorage.getItem('acp.look/'+key)
      if(validLook(value))return value
    }
  }catch{}
  return 'grove'
}
export function saveLook(scope,id){
  if(validLook(id))try{localStorage.setItem('acp.look/'+scope,id)}catch{}
}

// A cover with no project uses the three original characters. An attached roster
// uses exactly one chair per entry and keeps a larger middle seat for the lead.
export function coverSeats(n){
  if(n===3)return cover.seats
  if(n===1)return [{x:-.48,y:.42,z:-1.36,angle:.22,scale:1.38}]
  if(n===2)return [{x:-2.96,y:.42,z:-3.28,angle:.18,scale:1.22},
    {x:3.85,y:.015,z:1.18,angle:-.085,scale:1.18}]
  const rows=Math.ceil((n-1)/(n>13?5:n>7?4:3))
  const primary=rows===1?1.03:rows===2?.87:.662
  const seats=[{x:-1.31,y:.42,z:-4.02,angle:.119,scale:primary}]
  for(let row=0;row<rows;row++){
    const size=Math.floor((n-seats.length)/(rows-row))
    const spacing=Math.min(7.66,14.02/size)
    for(let col=0;col<size;col++){
      const x=(col-(size-1)*.5)*spacing+.38
      seats.push({x,y:.015,z:rows===1?2.46:rows===2?-.12+3.74*row:-1.15+2.68*row,
        angle:.106-Math.sign(x)*.135,scale:Math.min(.947,spacing/4.85,rows===2?.74:rows===3?.535:1)})
    }
  }
  return seats
}
