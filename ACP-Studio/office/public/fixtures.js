import {t as tr} from './i18n.js'
// Wall coordinates are in CSS pixels, measured at the overview camera.
// Each skin reserves a different stretch of wall, plus a safe gutter on each side.
// clock, board, width, height, sign width, lift, left and right window setbacks.
const proportions={
  grove: [1,1,1,1,1,9,22,22],
  studio:[1.06,1.04,1.14,.97,1.05,3,34,32],
  meadow:[1.02,1.03,1.04,1.04,1.09,5,42,40],
  anime: [.96,1.09,1.08,.93,1.08,7,30,36],
  toy:   [1.04,.98,1,1.05,.98,5,26,28],
  ink:   [.91,.98,1.10,.98,.98,6,26,22],
  court: [.90,.92,1.04,1.06,1.08,7,22,28],
  pixel: [1.06,1.02,1.03,.98,1.05,4,27,25],
  orbit: [.90,.96,1.02,.93,.93,8,24,24]
}
export const trims={
  grove: ['#31574b','#fff8da','#d8af63','#69432f','#9d633a'],
  studio:['#27363b','#faf8ef','#cfb18c','#151e24','#626e70'],
  meadow:['#273350','#fff1c3','#edbd6d','#533028','#885339'],
  anime: ['#26263e','#fffdf8','#ff6755','#131829','#efeeec'],
  toy:   ['#155386','#fffcec','#ffd165','#183452','#ed6340'],
  ink:   ['#fff4d9','#304f45','#bc6743','#765641','#bb9669'],
  court: ['#7d2922','#ffedb3','#efbe6a','#4d211b','#b0773c'],
  pixel: ['#ffe1a4','#523122','#a94d28','#562f20','#b56631'],
  orbit: ['#fffefa','#232d30','#ed7338','#323c3f','#d3dee0']
}
export function wallFit(style,b){
  const [left,right,pw,ph,sw,rise,lg,rg]=proportions[style]||proportions.grove
  const small=b.width<460
  const limit=b.width/2-(small?Math.min(24,Math.floor(b.width*.062)):b.width>=800?195:24)
  const panel=Math.round(small?Math.min(88,b.width*.242)*(1+(pw-1)*.3):b.panel*pw)
  const height=Math.round(b.height*ph)
  const diameter=Math.round(b.diameter*({studio:.88,meadow:.94,toy:.92,orbit:.88,ink:.91,court:.86,pixel:.91}[style]||1))
  const gap=style==='meadow'?18:small?10:16
  const sign=Math.min(Math.round(b.sign*sw),Math.floor(2*(limit-panel-gap)))
  const offset=Math.round(Math.min(limit-(small?panel:diameter)/2,Math.max((sign+diameter)/2+gap,b.offset*left)))
  const rightX=Math.round(Math.min(limit-panel/2,Math.max((sign+panel)/2+gap,b.offset*right)))
  const signH=Math.round(height*({studio:.57,meadow:.77,anime:.62,toy:.73,ink:.66,court:.79,pixel:.68,orbit:.63}[style]||.66))
  const signY=small?-4:-rise
  const clockY=style==='studio'?0:style==='ink'?3:style==='anime'?-3:-1
  const panelY=style==='court'?2:style==='anime'?3:style==='studio'?-2:0
  const lEdge=Math.ceil(offset+diameter/2+(small?Math.round(lg*.58):lg))
  const rEdge=Math.ceil(rightX+panel/2+(small?Math.round(rg*.48):rg))
  return {...b,sign,signH,signY,clockY,panelY,offset,rightX,diameter,panel,height,lEdge,rEdge,style}
}
const styles={
  grove:[.59,2.164,.50,2.02,0],studio:[1.165,2.165,.432,2.24,0],
  meadow:[.869,2.244,.58,2.19,0],anime:[.984,2.201,.474,2.09,.05],
  toy:[.678,2.374,.572,2.22,0],ink:[-.41,0,.47,1.97,-.015],
  court:[-.294,0,.49,1.96,0],pixel:[-.224,0,.41,2.18,0],orbit:[-.294,0,.46,1.93,.016]
}
export function deskFit(style,chief,text,unit){
  const [y,z,h,w,angle]=styles[style]||styles.grove
  const n=Array.from(text).reduce((v,c)=>v+(/[^\x00-\x7F]/.test(c)?1:.58),0)
  const height=Math.max(h,Math.min(1.48,18/unit))
  const width=Math.max(Math.min(chief?3.62:3.1,Math.max(w,(n+1.15)*h*.76)),Math.min(7.7,(n>4?79:62)/unit))
  return {width,height,angle,y:style==='grove'&&chief?.55:y,z:style==='grove'&&chief?2.246:z}
}
const families={
  court:'"Kaiti SC","STKaiti","Songti SC",serif',meadow:'Georgia,"Songti SC",serif',
  ink:'"Kaiti SC","STKaiti",Georgia,serif',pixel:'"Menlo","PingFang SC",monospace',
  orbit:'"Chalkboard SE","Kaiti SC",sans-serif',studio:'Manrope,"PingFang SC",sans-serif'
}
export function palette(style,custom={}){
  const [face,ink,trim,dark,rim]=trims[style]
  return [custom.face??face,custom.ink??ink,custom.trim??trim,dark,rim]
}
function write(c,text,style,x,y,size,width,fg,weight=720){
  const family=families[style]||'"Avenir Next","PingFang SC",sans-serif'
  const font=s=>(style==='anime'?'italic ':'')+weight+' '+s+'px '+family
  c.font=font(size);c.textAlign='center';c.textBaseline='middle'
  const measure=()=>c.measureText(text).width
  if(measure()>width)c.font=font(Math.max(.8*size,size*width/measure()))
  if(measure()>width*1.28&&Array.from(text).length>6){
    let a=Array.from(text)
    while(a.length>1&&measure()>width){a.pop();text=a.join('')+'…'}
  }
  c.fillStyle=fg;c.fillText(text,x,y,width)
}
function block(c,x,y,w,h,color,r=0){
  c.fillStyle=color
  if(!r){c.fillRect(x,y,w,h);return}
  c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
function dot(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
}
function line(c,color,w,...points){
  c.beginPath();c.strokeStyle=color;c.lineWidth=w
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
  c.stroke()
}
// Print the face of a plaque at its physical aspect ratio. Paper scenes stamp
// the same artwork directly onto the furniture before painting the foreground.
export function inscription(c,style,kind,text,w,h,info={},lead=false,custom={}){
  c.save()
  c.scale(h/64,h/64)
  const W=w*64/h,X=W/2,post=kind==='post',progress=kind==='progress'
  const [bg,fg,trim,dark,rim]=palette(style,custom)
  const accent=info.hot?'#fff0a9':trim
  const face=!custom.face&&post&&lead&&style==='grove'?'#214339':bg
  const border=!custom.trim&&post&&!lead&&style==='grove'?'#d7cbae':accent
  let inset=10
  if(style==='pixel'){
    // Offset timber courses, cut corners, square iron pins.
    block(c,4,0,W-8,64,dark);block(c,0,5,W,54,dark)
    block(c,4,4,W-8,54,rim);block(c,7,7,W-14,46,face)
    block(c,7,7,W-14,3,'#fff1bf');block(c,9,53,W-18,4,'#914027')
    for(const x of [10,W-15])for(const y of [11,44])block(c,x,y,5,5,dark)
    inset=13
  }else if(style==='court'){
    block(c,0,0,W,64,dark,4);block(c,3,3,W-6,57,accent,2)
    block(c,5,5,W-10,53,face,2)
    for(const s of [1,-1]){
      c.save();if(s<0){c.translate(W,0);c.scale(-1,1)}
      for(const y of [9,49])line(c,accent,1.6,17,y,9,y,9,y+6,14,y+6,14,y+3)
      block(c,1,19,3,23,rim);c.restore()
    }
    inset=15
  }else if(style==='ink'){
    block(c,0,2,W,61,dark,10);block(c,1,1,W-2,58,rim,11)
    block(c,3,2,W-6,54,face,10)
    line(c,'#c8a574',1.2,12,6,X,5,W-13,7)
    for(let j=0;j<52;j++)dot(c,7+(j*79.1)%(W-14),7+(j*13.12)%45,1,'#896c4421')
    for(const s of [-1,1]){
      const a=X+s*(X-9);dot(c,a,29,3.1,accent);dot(c,a+1,28,1.1,face)
    }
    inset=14
  }else if(style==='orbit'){
    block(c,0,3,W,61,dark,3);block(c,2,1,W-4,57,face,4)
    line(c,dark,2.2,1,52,2,1,W-3,2,W-1,57,4,58,1,51)
    for(const x of [6,W-9])line(c,accent,4,x,12,x+3,4)
  }else if(style==='anime'){
    block(c,0,0,W,64,dark);block(c,2,2,W-4,58,face)
    c.fillStyle=accent;c.beginPath();c.moveTo(0,0);c.lineTo(18,0);c.lineTo(3,64);c.lineTo(0,64);c.fill()
    line(c,'#fffbee',2,5,61,20,1)
    for(let i=0;i<3;i++)line(c,accent,3,W-6-i*6,59,W-2-i*6,48)
    inset=15
  }else if(style==='studio'){
    block(c,0,0,W,64,dark,2);block(c,1,1,W-2,58,face,2)
    block(c,2,1,W-4,2,'#a9b8b8')
    block(c,2,58,W-4,3,accent)
    for(const x of [6,W-6])dot(c,x,30,1.7,'#dfe5dc')
  }else if(style==='toy'){
    block(c,0,0,W,64,dark,7);block(c,1,1,W-2,58,lead?rim:face,7)
    block(c,5,4,W-10,49,face,4)
    for(const a of [9,W-9]){
      dot(c,a,31,5,dark);dot(c,a,29,5,accent);dot(c,a-1,27,2,'#fff3bd')
    }
    inset=16
  }else if(style==='meadow'){
    block(c,0,0,W,64,dark,10);block(c,2,1,W-4,60,accent,9);block(c,4,3,W-8,55,face,7)
    for(const a of [9,W-9]){
      line(c,accent,1.25,a,13,a,47)
      c.save();c.translate(a,30);c.rotate(Math.PI/4);block(c,-3,-3,6,6,accent);c.restore()
    }
    inset=14
  }else{
    block(c,0,0,W,64,dark,8);block(c,1,1,W-2,59,border,7)
    block(c,post?4:3,3,W-(post?8:6),54,face,6)
    for(const x of [9,W-9]){
      dot(c,x,31,2.75,'#182e28');dot(c,x,30,2.25,border);dot(c,x,29,1,'#fffbe3')
    }
    inset=14
  }
  const center=style==='anime'?X+4:X
  if(progress){
    const meter=info.meter
    const y=meter?19:22
    write(c,tr('项目进度','Progress'),style,center-4,y,15,W-inset*2-9,fg,740)
    const d=info.open?-1:1
    line(c,fg,1.8,W-inset-7,y-2*d,W-inset-4,y+1*d,W-inset-1,y-2*d)
    write(c,text,style,center,meter?36:41,12.5,W-2*inset,fg,530)
    if(meter){
      const width=W-inset*2-6,amount=meter.value/meter.total
      const n=meter.mode==='steps'?meter.total:1
      const color=custom.trim||(['ink','pixel','orbit'].includes(style)?'#a04226':accent)
      for(let j=0;j<n;j++){
        const x=inset+3+j*width/n,span=width/n-1.8
        block(c,x,46,span,3.2,fg+'44',1)
        if(n===1||j<meter.value)block(c,x,46,n===1?span*amount:span,3.2,
          n>1&&j<meter.value-1?fg:color,1)
      }
    }
  }else{
    const size=post?41:style==='court'?36:35
    const label=!post&&/^[A-Z]{2,4}$/.test(text)?text.split('').join(' '):text
    const glyphs=Array.from(label)
    if(!post&&glyphs.length>6&&/[^\x00-\x7f]/.test(label)){
      const mid=Math.ceil(glyphs.length/2)
      write(c,glyphs.slice(0,mid).join(''),style,center,19,24,W-inset*2-4,fg,770)
      write(c,glyphs.slice(mid).join(''),style,center,43,24,W-inset*2-4,fg,770)
    }else write(c,label,style,center,32,size,W-inset*2-4,fg,post?760:800)
  }
  c.restore()
}
