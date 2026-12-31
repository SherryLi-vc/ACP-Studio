import {drawMark} from './marks.js'
import {deskPost} from './identity.js'
import {inscription} from './fixtures.js'
import {dialPalette} from './placement.js'
import {rad} from './motion.js'
import {clockAngles} from './layout.js'
import {costume,compileSkin} from './skin.js'
import {illustration,panorama,tintWindow,weatherMotion} from './landscape.js'
import {outside} from './weather.js'
import {ellipse,curve,person,limb,stroke,preview,spirit} from './illustrator.js'
import {court} from './court.js'
import {village} from './village.js'
import {stick} from './stick.js'

function paperClock(c,pin,dial,style){
  if(!dial.diameter)return
  const r=dial.diameter/2
  c.save()
  c.translate(pin.x-dial.offset,pin.y)
  c.scale(r,r)
  const custom=dial.custom.clock
  const [face,ink,trim]=dialPalette(custom.style,custom)
  c.fillStyle=face;c.strokeStyle=trim;c.lineWidth=.135
  c.beginPath()
  if(custom.shape==='square')c.roundRect(-.93,-.93,1.86,1.86,.09)
  else c.arc(0,0,.93,0,2*Math.PI)
  c.fill();c.stroke()
  c.lineCap='round';c.strokeStyle=ink
  function line(angle,start,end,width){
    c.save();c.rotate(angle);c.lineWidth=width
    c.beginPath();c.moveTo(0,-start);c.lineTo(0,-end);c.stroke();c.restore()
  }
  for(let i=0;i<12;i+=custom.ticks===4?3:1)line(i*Math.PI/6,i%3?.73:.64,.76,.065)
  const [hour,minute]=clockAngles(new Date())
  line(hour,0,.39,.115);line(minute,0,.57,.084)
  c.fillStyle='#ba6540'
  c.beginPath();c.arc(0,0,.093,0,Math.PI*2);c.fill()
  c.restore()
}
const palettes={court,pixel:village,orbit:stick}
export function folioPreview(style,c,t,view=compileSkin(style)){
  const m=costume({chief:true,seed:3,variant:0},view)
  if(style==='ink')return preview(c,t,m)
  const set=palettes[style]
  c.clearRect(0,0,312,264)
  c.save();c.translate(156,247);c.scale(.75,.75)
  const p=set.person(c,m,t,{stand:1,step:t*7,pace:t?.77:0},'unknown',.25)
  for(const s of [-1,1])set.limb(c,p,s,s*48-s*p.stride*24,-76,false)
  c.restore()
}

const tau=2*Math.PI,lerp=(a,b,u)=>a+(b-a)*u
// Layout also serves the pointer hit-test. No 3D furniture or lighting enters this canvas.
export function paperSeats(n){
  if(n===1)return [[0,1.82,1.59]]
  if(n===2)return [[-2.99,.84,1.25],[3.29,2.61,1.087]]
  if(n===3)return [[0,.227,1.232],[-3.45,3.373,1.215],[3.45,3.28,1.215]]
  const cols=n>13?5:n>7?4:3,rows=Math.ceil((n-1)/cols),slots=[]
  const z=rows===1?.206:rows===2?-1.042:-1.53
  slots.push([0,z,rows===1?1.085:rows===2?.86:.743])
  for(let i=0;i<rows;i++){
    const remaining=n-slots.length,size=Math.ceil(remaining/(rows-i))
    const spread=Math.min(5,13.31/size)
    for(let j=0;j<size;j++)slots.push([(j-(size-1)*.5)*spread,lerp(z,3.91,(i+1)/rows),
      Math.min(spread/4.04,rows===1?.93:rows===2?.716:.504)])
  }
  return slots
}
function local(c,x,y,k,fn){
  c.save();c.translate(x,y);c.scale(k,k);fn();c.restore()
}
function pigment(c){
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=420
  const q=sheet.getContext('2d')
  let seed=4195
  function rnd(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
  for(let layer=0;layer<5;layer++){
    const d=420/(1<<layer),grain=document.createElement('canvas')
    grain.width=grain.height=Math.ceil(d)
    const b=grain.getContext('2d'),p=b.createImageData(grain.width,grain.height)
    for(let n=0;n<p.data.length;n+=4){
      const white=rnd()<.5
      p.data[n]=white?255:94;p.data[n+1]=white?250:66;p.data[n+2]=white?230:49
      p.data[n+3]=rnd()*(layer===0?59:layer===1?32:17)
    }
    b.putImageData(p,0,0);q.drawImage(grain,0,0,420,420)
  }
  return c.createPattern(sheet,'repeat')
}
function wash(c,x,y,w,h,seed=7){
  for(let j=0;j<16;j++){
    const tint=j%2?'#8a79631a':'#ac906310'
    ellipse(c,x+w*.24*Math.cos(seed*j),y+h*.369*Math.sin(j),w*(.63+.18*Math.cos(j)),h*(.46+.158*Math.sin(j*4)),tint,null,.025*Math.sin(j))
  }
}
function sprig(c,x,y,u,t,flip){
  c.save();c.translate(x,y);c.scale(flip*u,u)
  const bend=Math.sin(t*.829)*4
  curve(c,'#58756299',1.36,0,0,17,-19,29,-76,61+bend,-91)
  for(let i=1;i<9;i++){
    const q=i/9,s=i%2?-1:1
    const x=q*(46+14*q)+bend*q,y=q*-94
    ellipse(c,x+s*9,y-5,14,5+i%2,['#638574ab','#94a167b9','#70958b90'][i%3],null,-s*.68)
    curve(c,'#61725699',.9,x,y,x+20*s,y-14)
  }
  c.restore()
}
function landscape(c,w,h,night,t,home,v,wall,view,frame){
  const bg=panorama(view,'lagoon'),alto=Math.min(h*.68,w*.516),ph=home?alto:Math.min(h*.56,Math.max(h*.263,wall))
  const skyW=Math.max(w,ph*2.34),dx=(w-skyW)/2
  c.fillStyle=night?'#dad6cf':'#fff8ea';c.fillRect(0,0,w,h)
  if(bg){
    c.save();c.beginPath();c.rect(0,0,w,ph);c.clip()
    if(home)c.drawImage(bg,dx,0,skyW,ph)
    else{
      const outer=Math.max(ph,w*.226)
      c.drawImage(bg,dx,-(outer-ph)*.68,skyW,outer)
    }
    c.restore()
  }
  tintWindow(c,w,ph,v,night,'ink')
  c.save();c.beginPath();c.rect(0,0,w,ph);c.clip()
  c.save();c.globalAlpha=.65
  weatherMotion(c,w,ph,v,t)
  c.restore()
  for(let j=0;j<11;j++){
    const p=(j*.64+t*.041)%1,x=w*((.754*j+Math.sin(j+t*.61)*.027+.1*p+1)%1)
    ellipse(c,x,ph*p,3.24,1.68,['#bb675894','#e99d7594','#edc49682'][j%3],null,t+j)
  }
  c.restore()
  const paper=night?'#dad6cf':'#fff8ea'
  const fade=c.createLinearGradient(0,ph*.704,0,ph)
  fade.addColorStop(0,paper+'00');fade.addColorStop(1,paper)
  c.fillStyle=fade;c.fillRect(0,ph*.7,w,ph*.304)
  if(!home){
    if(frame){
      // Reserve an opaque paper partition between the two painted windows.
      c.fillStyle=paper;c.fillRect(frame.left,0,frame.right-frame.left,ph*.881)
      c.fillStyle='#b4935f14';c.fillRect(frame.left,0,frame.right-frame.left,ph*.881)
    }
    for(const side of [-1,1]){
      const x=frame?(side<0?frame.left:frame.right):w/2+side*w*.161
      curve(c,'#ab7f5066',2.15,x,-3,x-side*.72,ph*.385,x,ph*.874)
      curve(c,'#faf3ded6',5,x+4,-3,x+3,ph*.385,x+5,ph*.874)
      curve(c,'#977d5c80',1.4,x,ph*.422,x+side*12,ph*.147,x+side*71,-4)
    }
    curve(c,'#95704b73',1.28,0,ph*.881,w*.428,ph*.873,w,ph*.883)
  }
  // A pale pool of diluted colour, broken pencil lines and a botanical border.
  for(let j=0;j<47;j++){
    const x=w*(1+Math.sin(j*15.623))*.5,y=h*(.771+.156*Math.sin(j*4.71))
    ellipse(c,x,y,w*.141*(.74+.24*Math.cos(j*13)),h*.068,j%3?'#d7a7660c':'#5298890e',null,.08*Math.sin(j))
  }
  for(let i=0;i<7;i++){
    const x=w*((i*.618)%1),y=lerp(ph,h,i/7)
    curve(c,'#af875535',.8,x,y,x+w*.14,y-1,x+w*.39,y+.73)
  }
  const u=Math.min(w/780,h/465)
  for(const s of [-1,1]){
    const x=s<0?w*.976:w*.024
    sprig(c,x,h*.882,u,t,s);sprig(c,x+s*15*u,h*.902,u*.632,t+.537,s)
  }
  if(home){
    const mask=c.createRadialGradient(0,0,.68,0,0,1)
    mask.addColorStop(0,'#fff');mask.addColorStop(.831,'#ffffffee');mask.addColorStop(1,'#ffffff00')
    c.save();c.translate(w*.5,h*.5);c.scale(w*.649,h*.642)
    c.globalCompositeOperation='destination-in';c.fillStyle=mask;c.fillRect(-1,-1,2,2);c.restore()
    c.save();c.globalCompositeOperation='destination-in'
    for(const g of [c.createLinearGradient(0,0,w,0),c.createLinearGradient(0,0,0,h)]){
      for(const [x,a] of [[0,0],[.043,.46],[.107,1],[.89,1],[.96,.49],[1,0]])g.addColorStop(x,'rgba(255,255,255,'+a+')')
      c.fillStyle=g;c.fillRect(0,0,w,h)
    }
    c.restore()
  }
}
function bench(c,m,t,copy,working,mark){
  const width=m.chief?401:366,flipped=m.pcSide<0
  c.save()
  if(flipped)c.scale(-1,1)
  if(copy)c.drawImage(copy,-width/2,-70-width*.200,width,width*.489)
  else{
    curve(c,'#bf8754',13,-180,-68,180,-68)
    for(const s of [-1,1])curve(c,'#b89168',10,s*138,-63,s*147,30)
  }
  if(copy&&mark)drawMark(c,mark,width*.361,-70-width*.117,width*.082,'#fff9e9',flipped)
  const [,tone,dark,accent]=spirit(m)
  const sx=width*.292,sy=-70-width*.105
  if(!copy||!mark){
    ellipse(c,sx,sy,10,10,dark,'#ffefcf',0,1.5)
    ellipse(c,sx-2,sy+1,6,4,tone,null,-.66)
    ellipse(c,sx+5,sy-4,3,3,working?accent:'#cbd6cf')
  }
  for(let j=0;j<2;j++){
    const d=(t*.56+j*.5)%1
    curve(c,'rgba(122,110,94,'+(.4*Math.sin(d*Math.PI))+')',1.23,-.238*width,-width*.041-70-d*20,-.258*width,-91-d*25,-.226*width,-103-d*19)
  }
  c.restore()
  stroke(c,'M-55 -77 L50 -77 L56 -59 L-57 -59Z','#a29680','#726a5b')
  for(let j=0;j<3;j++)for(let i=0;i<12;i++){
    c.fillStyle=working&&Math.floor(t*14)%12===i&&j===1?'#e57850':'#f7eacf'
    c.fillRect(i*8.414-50,-75+5*j,7.37,4)
  }
  stroke(c,'M-43 -55 Q-20 -54 43 -55 L42 -34 L-43 -33Z',m.chief?'#425d59':'#657a70','#8d7355')
  c.font='bold 12px Georgia, "PingFang SC", serif';c.fillStyle='#fff8e6';c.textAlign='center'
  if(!m.post)c.fillText(String(m.zone||'').slice(0,13),0,-40,73)
}
export function handPoint(actor,page,s,weight,from){
  const x=s*page.w*.5,y=page.h*.08,a=page.angle||0
  const dx=(page.x-actor.x+x*Math.cos(a)-y*Math.sin(a))*100/actor.size
  const dy=(page.y-actor.y+y*Math.cos(a)+x*Math.sin(a))*100/actor.size
  return [lerp(from[0],dx,weight),lerp(from[1],dy,weight)]
}
function envelope(c,page){
  c.save();c.translate(page.x,page.y);c.scale(page.w/100,page.h/62);c.globalAlpha=page.alpha
  stroke(c,'M-50 -31 L49 -30 L50 30 Q4 32 -50 30Z','#e88469','#944b38',1.75)
  stroke(c,'M-50 29 L-2 -6 L50 30Z','#d76d5c80','#b96755')
  stroke(c,'M-50 -30 L1 8 L49 -30Z','#ffbd92','#aa5642',1.48)
  ellipse(c,0,5,7,7,'#ac4939','#8b4a39')
  curve(c,'#ffd9a4',1.44,-3,4,0,8,3,2)
  c.restore()
}
export function storybook(source,home=false){
  const canvas=document.createElement('canvas')
  canvas.className='storybook';canvas.setAttribute('aria-hidden','true')
  source.after(canvas);canvas.hidden=true
  const c=canvas.getContext('2d'),grain=pigment(c)
  let hits=[],style,set,actors,desks,view
  const wave=new Map()
  function visible(on,id='ink',profile=compileSkin(id)){
    view=profile
    style=id;set=palettes[id];actors=palettes[view.cast];desks=palettes[view.desk]
    canvas.dataset.look=id
    canvas.hidden=!on
    source.style.opacity=on?'0':''
  }
  function begin(t,night,wall,frame){
    const w=source.clientWidth,h=source.clientHeight,dpr=Math.min(2,devicePixelRatio||1)
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    }
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h)
    c.imageSmoothingEnabled=style!=='pixel'
    ;(set?.background||landscape)(c,w,h,night,t,home,outside(),wall,view,frame)
    hits=[]
    return {w,h}
  }
  function finish(night,w,h){
    c.save();c.globalCompositeOperation='source-atop'
    if(night){c.fillStyle='#2a36443d';c.fillRect(0,0,w,h)}
    if(style==='ink'||style==='court'){c.globalAlpha=.278;c.fillStyle=grain;c.fillRect(0,0,w,h)}
    c.restore()
  }
  function paint(stations,t,night,page){
    const desk=!desks&&illustration('desk'),held=[]
    const drawMail={pixel:village.letter,scroll:court.letter,envelope}[view.letter]
    const queue=[]
    for(const obj of stations){
      const {state,seat}=obj
      const p=obj.pose||{},act=p.motion
      const pose=act?{...p,nod:(p.nod||0)+act.nod/18}:p
      const turn=(obj.turn||0)+(act?.turn||0)*rad
      const at=act&&!p.visit&&state!=='handling'?
        {...obj.at,x:obj.at.x-obj.at.size*Math.sin(act.sway*rad),y:obj.at.y-obj.at.size*act.hop}:obj.at
      const m=costume(obj.m,view)
      const scale=at.size/100,station=(fn)=>local(c,seat.x,seat.y,seat.size/100,fn)
      let body
      const clock=t+(m.seed%29)*.236,time=view.cast==='pixel'?Math.floor(clock*9)/9:clock
      hits.push({x:seat.x,y:seat.y,r:seat.size,id:m.id})
      const moving=pose.stand>.9&&Math.abs(at.x-seat.x)+Math.abs(at.y-seat.y)>scale*88
      queue.push([seat.y-seat.size*.22,()=>station(()=>{
        if(desks)return desks.chair(c,m)
        wash(c,0,26,203,22)
        ellipse(c,0,-80,49,63,'#92795f73','#77533b')
        for(const s of [-1,1])curve(c,'#856340',7,s*37,-46,s*44,21)
      })])
      queue.push([at.y,()=>local(c,at.x,at.y,scale,()=>{
        if(moving&&style!=='pixel')wash(c,0,7,58,12)
        body=(actors?.person||person)(c,m,time,pose,state,turn)
      })])
      queue.push([seat.y+.11*seat.size,()=>station(()=>{
        ;(desks?.desk||bench)(c,m,time,desk,state==='running',obj.mark)
        if(obj.anchor){
          const a=obj.anchor
          c.save();c.translate(a.x*100,a.y*100);c.rotate(a.angle)
          c.translate(-a.width*50,-a.height*50)
          inscription(c,a.custom.style,'post',deskPost(obj.m),a.width*100,a.height*100,{},m.chief,a.custom)
          c.restore()
        }
      })])
      queue.push([at.y+.13*at.size,()=>local(c,at.x,at.y,scale,()=>{
        const {working,stand,pace,stride}=body
        const read=state==='handling'&&!pose.visit
        if(read)drawMail(c,{x:0,y:-98,w:94,h:59,alpha:1})
        for(const s of [-1,1]){
          const beat=time*14.7+s*1.57
          let px=s*(working?23+7*Math.sin(beat*.31):38)
          let py=working?-75+5.7*Math.sin(beat):-79+1.5*Math.cos(time*1.7)
          if(read){px=s*45;py=-93}
          if(stand){px=lerp(px,s*(52+stride*18),stand);py=lerp(py,-78+pace*Math.sin(beat*.22)*8,stand)}
          const say=pose.gesture?.side===s?pose.gesture.amount:0
          if(say){px+=s*say*43;py-=say*58}
          const u=t-(wave.get(m.id)??-100)
          if(s===1&&!pose.visit&&u>=0&&u<1.48){
            const amount=Math.sin(Math.PI*u/1.48)
            px+=amount*(32+9*Math.sin(u*14));py-=amount*116
          }
          const hand=act?.[s<0?'left':'right']
          if(hand&&!read){
            px=lerp(px,s*hand.x*100,hand.w)
            py=lerp(py,-63-hand.y*100+(hand.z-.7)*17,hand.w)
          }
          const grip=pose.grips?.[s]
          if(grip&&page)[px,py]=handPoint(at,page,s,grip.weight,[px,py])
          const cap=(actors?.limb||limb)(c,body,s,px,py,!!(grip&&page),grip?.exchange||0)
          if(grip&&page)held.push(()=>local(c,at.x,at.y,scale,cap))
        }
      })])
    }
    queue.sort((a,b)=>a[0]-b[0])
    for(const [,fn] of queue)fn()
    if(page){
      if(page.angle&&view.letter!=='pixel'){
        c.save();c.translate(page.x,page.y);c.rotate(page.angle)
        drawMail(c,{...page,x:0,y:0});c.restore()
      }else drawMail(c,page)
      for(const fn of held)fn()
    }
  }
  function cover(staff,t,demo,motions){
    const night=outside()?.day===false
    const {w,h}=begin(t,night),unit=Math.min(w/14.23,h/10.68),seats=paperSeats(staff.length)
    const list=staff.map((m,i)=>{
      const [x,y,z]=seats[i],at={x:w*.5+x*unit,y:h*.5+y*unit,size:z*unit}
      const state=demo?(i?'running':'idle'):'unknown'
      return {at,seat:at,m,state,pose:motions?.pose(m,state,{},t),turn:m.pcSide*.265}
    })
    paint(list,t,night)
    finish(night,w,h)
  }
  function office(stations,t,night,trip,project,unit,pin,wall,zoom=1,brand='',info={}){
    const d=wall
    const {w,h}=begin(t,night,pin.y+(d.height*.5+10+d.cabinet*1.36)*zoom,
      {left:pin.x-d.lEdge*zoom,right:pin.x+d.rEdge*zoom,top:pin.y-(d.height*.5+10)*zoom})
    // Attach furniture, posts and signs to the same illustration coordinates.
    c.save();c.translate(pin.x,pin.y);c.scale(zoom,zoom)
    const cabinet=d.cabinet>0&&!set&&illustration('sideboard')
    if(cabinet){
      // Keep only the two painted cupboards. The old centre asset includes
      // a baked-in decorative clock, which would contradict the live dial.
      const cupboard=d.cabinet*2.78,y=d.height*.5+8
      c.drawImage(cabinet,0,221,780,503,d.bookX-cupboard*.5,y,cupboard,cupboard*503/780)
      c.drawImage(cabinet,1392,221,780,503,d.printerX-cupboard*.5,y,cupboard,cupboard*503/780)
    }
    if(style==='ink'||style==='pixel'){
      const y=-d.height*.5-5
      if(style==='ink'){
        c.fillStyle='#f8f1db';c.strokeStyle='#997c55';c.lineWidth=1.35
        c.beginPath();c.roundRect(-d.lEdge+3,y,d.lEdge+d.rEdge-6,d.height+12,9);c.fill();c.stroke()
      }else{
        for(let k=0;k<4;k++){
          c.fillStyle=k%2?'#b77848':'#c28a52'
          c.fillRect(-d.lEdge+4,y+k*(d.height+12)/4,d.lEdge+d.rEdge-8,(d.height+12)/4+1)
        }
        c.strokeStyle='#643d28';c.lineWidth=3
        c.strokeRect(-d.lEdge+4,y,d.lEdge+d.rEdge-8,d.height+12)
      }
    }
    if(style==='court'){
      c.fillStyle='#5b2a20'
      for(const s of [-1,1])c.fillRect(d.signX+s*(d.sign*.33)-1,-d.height*.8,2,d.height*.8+d.signY-d.signH*.42)
    }
    paperClock(c,{x:0,y:d.clockY},d,style)
    c.save();c.translate(d.signX-d.sign/2,d.signY-d.signH/2)
    inscription(c,d.custom.sign.style,'sign',brand,d.sign,d.signH,{},false,d.custom.sign);c.restore()
    c.translate(d.rightX-d.panel/2,d.panelY-d.panelH/2)
    inscription(c,d.custom.progress.style,'progress',info.stage,d.panel,d.panelH,info,false,d.custom.progress)
    c.restore()
    const list=stations.map(s=>{
      const size=unit*s.g.scale.x
      const at={...project(s.toy.root),size},seat={...project(s.g),size}
      const pose=s.displayPose||s.pose||{}
      const yaw=s.toy.root.rotation.y
      const turn=pose.visit?Math.sin(yaw)*.93:s.m.pcSide*.25
      return {m:s.m,mark:s.mark,at,seat,pose,state:s.state,turn,anchor:s.anchor}
    })
    let page
    if(trip?.letter&&trip.mail.visible){
      const mail=trip.mail,where=project(mail),u=unit*mail.scale.x
      const upright=Math.min(1,Math.abs(mail.matrixWorld.elements[5]/mail.scale.x))
      page={angle:view.letter==='pixel'?0:-(trip.extraRoll||0),x:where.x,y:where.y-(1-upright)*u*.158,w:u*.992,h:u*(.196+.421*upright),alpha:mail.children.at(-1)?.material?.opacity??1}
    }
    paint(list,t,night,page)
    finish(night,w,h)
  }
  return {cover,office,visible,wave(id,t){wave.set(id,t)},
    pick(x,y){return [...hits].reverse().find(p=>Math.abs(x-p.x)<p.r*1.91&&y>p.y-3.13*p.r&&y<p.y+.47*p.r)?.id}}
}
