import {t as tr} from './i18n.js'
// Every window receives the same local weather snapshot. Rain, snow and
// wind are drawn on the window surface, never over a person or a label.
import {outside} from './weather.js'
const sheets=new Map(),layers=new Set(),tau=2*Math.PI
const seasonal={
  spring:['#e79c92','#fff1da','#a9bf76'],summer:['#42876b','#94b863','#b7cf89'],
  autumn:['#bc5934','#edaf4a','#be7438'],winter:['#768c99','#c1d0da','#eaeff0'],
  tropic:['#216448','#439453','#8bc072']
}
const pictures=new Map()
export function panorama(view,fallback){
  if(!view?.panorama){
    const name=view?.window||fallback
    return name?illustration(name):null
  }
  const url=view.panorama
  if(!pictures.has(url)){
    const im=new Image()
    pictures.set(url,im)
    if(pictures.size>5)pictures.delete(pictures.keys().next().value)
    im.onload=()=>window.dispatchEvent(new CustomEvent('studio-art',{detail:'panorama'}))
    im.src=url
  }
  const im=pictures.get(url)
  return im.complete&&im.naturalWidth?im:null
}
export async function checkPicture(entry){
  if(!entry.panorama)return
  const im=new Image()
  im.src=entry.panorama
  try{await im.decode()}catch{throw Error(tr('panorama · 图片无法解码，请重新选择。','panorama · Cannot decode the image. Choose another.'))}
}
export function illustration(id){
  if(!sheets.has(id)){
    // Intrinsic dimensions can be available before pixels are ready to draw.
    // Publish the image only after load so an unpainted frame cannot be cached.
    const im=new Image()
    sheets.set(id,null)
    im.onload=()=>{
      sheets.set(id,im)
      window.dispatchEvent(new CustomEvent('studio-art',{detail:id}))
    }
    im.src=new URL('./art/'+id+'.png',import.meta.url).href
  }
  return sheets.get(id)
}
const frac=x=>x-Math.floor(x)
function dot(c,x,y,w,h,color,a=0){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,a,0,tau);c.fill()
}
function branch(c,season,pixel,k,ratio){
  const colors=seasonal[season]
  c.save()
  c.translate(k?1030:-6,278);c.scale((k?-1:1)/ratio,1)
  c.strokeStyle=season==='winter'?'#716967':'#695344';c.lineCap='round'
  for(let j=0;j<6;j++){
    c.lineWidth=8-j
    const end=78+19*j,top=20-45*j
    c.beginPath();c.moveTo(-22,32);c.quadraticCurveTo(70,31-j*29,end,top);c.stroke()
    for(let i=0;i<12;i++){
      const x=end-48+frac(i*.718+j*.72)*84,y=top-20+frac(i*.467+j*.56)*58
      const col=colors[(i+j)%3]
      if(season==='winter'&&i<9)continue
      if(pixel){c.fillStyle=col;c.fillRect(x,y,18,16)}
      else dot(c,x,y,season==='tropic'?35:18,season==='spring'?10:8,col,i*3.31+j)
    }
  }
  c.restore()
}
export function tintWindow(c,w,h,v,night,id){
  const ratio=(id==='ink'||id==='pixel')?w*384/(h*1024):({studio:1.39,anime:1.44,grove:1.184,orbit:1.56,toy:1.025,meadow:1.41,pixel:1.68})[id]||1
  const orb=(x,y,r,color)=>dot(c,x,y,r/ratio,r,color)
  c.save();c.scale(w/1024,h/384)
  const layer=(color)=>{c.fillStyle=color;c.fillRect(0,0,1024,384)}
  if(v){
    layer(({spring:'#ffc59b14',summer:'#fde69914',autumn:'#f09c4044',winter:'#cae3fa5c',tropic:'#44b66f22'})[v.season])
    for(let k=0;k<2;k++)branch(c,v.season,id==='pixel',k,Math.max(.83,ratio))
    if(v.weather==='mist')layer('#e1ebeac9')
    if(v.weather==='cloud'||v.weather==='overcast'){
      layer(v.weather==='cloud'?'#bccede30':'#8191a572')
      for(let i=0;i<14;i++){
        const x=i*85-29,y=12+16*Math.sin(i*1.63)
        dot(c,x,y,102,34+(i*11)%39,'#f8f6ef9e')
      }
    }
    if(v.weather==='rain'||v.weather==='snow'||v.weather==='storm'){
      layer(v.weather==='snow'?'#d7e4ea8f':v.weather==='storm'?'#203654aa':'#36567182')
    }
    if(v.weather==='clear'&&!night&&id!=='studio'&&id!=='orbit')orb(745,89,32,'#fff7c7dd')
  }
  if(!v&&!night&&['pixel','meadow','anime','toy'].includes(id))orb(236,96,41,'#fff4ce')
  if(night){
    layer('#18264b9e')
    if(!v||v.weather==='clear'||v.weather==='cloud'){
      if(id!=='orbit')orb(731,94,25,'#fff3c9')
      for(let i=0;i<50;i++)orb(frac(i*.329)*1024,frac(i*.573)*175,1.87,'#fffdea')
    }
  }
  c.restore()
}
export function weatherMotion(c,w,h,v,t){
  if(!v)return
  c.save()
  c.scale(w/1024,h/384)
  const ratio=w*384/(1024*h)
  const snow=v.weather==='snow',rain=v.weather==='rain'||v.weather==='storm'
  const wind=.16+v.wind/67
  if(rain||snow){
    c.lineWidth=1.64/Math.max(1,ratio*.76);c.lineCap='round';c.strokeStyle='#f4f9ffab'
    c.beginPath()
    for(let i=0;i<(snow?146:177);i++){
      const u=frac(i*.56983+t*(snow?.127:1.23)*(1+.331*Math.sin(i)))
      const x=1024*frac(i*.754878+wind*u*.144+Math.sin(i+t*2)*(snow?.011:0))
      if(snow)dot(c,x,u*384,(2+i%4)/ratio,2+i%4,'#fffdf9df')
      else{c.moveTo(x,384*u);c.lineTo(x+wind*7,384*u+11+i%9)}
    }
    if(rain)c.stroke()
  }else if(v.weather!=='mist'&&v.season!=='winter'){
    const colors=seasonal[v.season]
    for(let i=0;i<13;i++){
      const u=frac(i*.56983+t*.103)
      dot(c,1024*frac(i*.754878+wind*u*.477),384*u+17*Math.cos(t+i),7,3,colors[i%3],2*t+i)
    }
  }
  c.restore()
}
export function windowLayer(tex,id,offset,night){
  const frame=tex.image,c=frame.getContext('2d')
  const base=document.createElement('canvas'),bed=document.createElement('canvas')
  const w=base.width=bed.width=frame.width,h=base.height=bed.height=frame.height
  base.getContext('2d').drawImage(frame,0,0)
  let key='',stamp=-100,lastImage
  tex.generateMipmaps=false
  const repaint=(t)=>{
    const v=outside(),image=panorama(tex.userData?.view,{meadow:'academy',studio:'city',grove:'forest'}[id])
    if(image!==lastImage){key='';lastImage=image}
    const token=[v?.season,v?.weather,v?.at,image?.width].join()
    if(key===token&&(!v||Math.abs(t-stamp)<1/16))return
    if(key!==token){
      key=token
      const b=bed.getContext('2d')
      b.save()
      if(image&&offset){b.translate(w,0);b.scale(-1,1)}
      b.drawImage(base,0,0,w,h)
      if(image)b.drawImage(image,0,0,w,h)
      b.restore()
      tintWindow(b,w,h,v,night,id)
    }
    stamp=t
    c.drawImage(bed,0,0)
    weatherMotion(c,w,h,v,t)
    tex.needsUpdate=true
  }
  layers.add(repaint)
  tex.addEventListener('dispose',()=>layers.delete(repaint))
  repaint(0)
  return tex
}
export function updateSky(time){for(const render of layers)render(time)}
