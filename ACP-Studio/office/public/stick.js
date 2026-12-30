// A continuous line sketch on squared paper. Its actors use the same hand
// targets, timing, picking and event history as the other illustrations.
import {ellipse,curve,stroke} from './illustrator.js'
import {panorama,tintWindow,weatherMotion} from './landscape.js'
const pen='#232e36',paper='#fffefa',slate='#657580',light='#b5c5ce',accent='#dc623d'
function rect(c,x,y,w,h,color,border=null,width=2){
  c.fillStyle=color;c.fillRect(x,y,w,h)
  if(border){c.strokeStyle=border;c.lineWidth=width;c.strokeRect(x,y,w,h)}
}
function background(c,w,h,night,t,home,v,wall,view,frame){
  const ph=home?h*.316:Math.min(w*.46,Math.max(h*.25,Math.min(h*.4,wall)))
  rect(c,0,0,w,h,paper)
  const q=Math.max(13,Math.round(w/53))
  for(let x=w/2%q;x<w;x+=q)curve(c,'#dbe4e9',.7,x,0,x,h)
  for(let y=0;y<h;y+=q)curve(c,'#dbe4e9',.7,0,y,w,y)
  for(const s of [-1,1]){
    const x=frame?(s<0?w*.035:frame.right):w*(s<0?.047:.62),y=ph*.129
    const a=frame?(s<0?frame.left-x:w*.965-x):w*.333,b=ph*.786
    if(a<58)continue
    c.save();c.translate(x,y)
    c.beginPath();c.rect(0,0,a,b);c.clip()
    rect(c,0,0,a,b,'#eff5f5')
    for(let j=0;j<13;j++){
      const x=a*j/13,y=b*(.26+.41*Math.sin(j*5.123)**2)
      rect(c,x,y,a/13,b,paper,light,1.5)
      for(let k=0;k<5;k++)for(let i=0;i<2;i++)rect(c,x+a*(.014+.03*i),y+b*(.097+.135*k),a*.013,b*.041,light)
    }
    const img=panorama(view)
    if(img)c.drawImage(img,0,0,a,b)
    tintWindow(c,a,b,v,night,'orbit');weatherMotion(c,a,b,v,t)
    c.restore()
    c.strokeStyle=slate;c.lineWidth=2;c.strokeRect(x,y,a,b)
    for(let i=1;i<3;i++)curve(c,slate,1.5,x+a*i/3,y,x+a*i/3,y+b)
    curve(c,pen,2.5,x-4,y+b+2,x+a+4,y+b+2)
  }
  curve(c,slate,1.4,0,ph,w,ph)
  if(home){
    const y=ph*.48,u=Math.min(w*.062,ph*.295)
    ellipse(c,w/2,y,u,u,paper,pen,0,2)
    for(const [angle,len,color] of [[-.84,.52,pen],[.64,.74,pen],[t*.12,.86,accent]]){
      curve(c,color,2,w/2,y,w/2+u*Math.sin(angle)*len,y-u*Math.cos(angle)*len)
    }
  }
}
function chair(c,m){
  ellipse(c,0,23,183,12,'#8696a327')
  for(const s of [-1,1])curve(c,slate,5,s*42,-76,s*55,16)
  rect(c,-49,-122,98,60,m.chief?'#ffe2cd':'#e6ebec',slate,4)
}
function person(c,m,t,pose,state,turn){
  const {stand=0,step=0,pace=0,nod=0,visit=false}=pose
  const stride=pace*Math.sin(step),working=state==='running'&&!visit,rest=state==='idle'&&!visit
  const x=turn*10+stride*5+(working?8:0),y=-143-stand*24+Math.sin(t*2)*2+Math.abs(stride)*5+(rest?6:0)
  const col=m.color||m.accent||accent
  for(const s of [-1,1]){
    const dx=s*21+s*stride*32,dy=-4-16*Math.max(0,s*stride)
    const a=dx*.63+s*11+9*stride,b=(y+79+dy)*.47
    curve(c,pen,8,0,y+73,a,b);curve(c,pen,8,a,b,dx,dy)
    curve(c,pen,10,dx,dy,dx+s*16,dy)
  }
  curve(c,pen,9,0,y+76,x,y+44,x,y-8)
  c.save();c.translate(x,y-55+nod*12);c.rotate((working?.063*Math.sin(4*t):rest?-.24:.06*stride)+(pose.motion?.tilt||0)*Math.PI/180)
  ellipse(c,0,0,58,57,paper,pen,0,6)
  const kind=(m.styleIndex??m.seed)%5
  for(const s of [-1,1]){
    const a=turn*15+s*18
    if(rest||Math.sin(t*2.08)>.975)curve(c,pen,3.6,a-7,1,a,6,a+7,1)
    else ellipse(c,a,0,3.7,8,pen)
    if(m.chief||kind===3)ellipse(c,a,1,15,15,null,pen,0,3.7)
    if(working)curve(c,pen,3,a-7,-19-3*s,a+8,-19+3*s)
  }
  if(m.chief||kind===3)curve(c,pen,4,turn*15-3,-1,turn*15+3,-1)
  if(visit&&Math.abs(nod)>.1)ellipse(c,turn*10,23,6,5+2*Math.sin(10*t),pen)
  else curve(c,pen,3.2,-12,21,turn*10,32,14,20)
  if(m.chief){
    stroke(c,'M-32 -51 L-35 -78 -15 -67 0 -88 14 -66 35 -77 29 -51Z','#f4b551',pen,4)
    stroke(c,'M-11 62 L10 62 4 73 10 107 0 119 -10 107 -4 73Z',col,pen,2)
  }else if(kind===0){
    curve(c,pen,6,-64,-4,-66,-94,67,-94,64,-4)
    for(const s of [-1,1])ellipse(c,61*s,2,10,21,col,pen,0,4)
  }else if(kind===1){
    ellipse(c,-29,-62,18,19,pen);curve(c,col,7,-39,-53,-16,-63)
  }else if(kind===2){
    stroke(c,'M-49 -33 Q-35 -88 28 -61 L49 -32 81 -31 76 -23 -51 -23Z',col,pen,4)
  }else if(kind===4)for(let i=-1;i<=1;i++)curve(c,pen,5,i*12,-55,i*12+10,-78)
  if(!m.chief&&m.styleIndex>=5){
    if(m.styleIndex<10)for(const s of [-1,1])ellipse(c,s*29,21,9,5,col)
    else curve(c,col,7,-48,-29,0,-41,48,-29)
  }
  if(!m.chief)curve(c,col,9,-17,60,0,64,20,58)
  c.restore()
  return {x,y,stride,stand,pace,working}
}
function limb(c,p,s,x,y,held,k=0){
  const a=p.x,b=p.y+21,ex=(x+a)/2+s*(1-k*2)*23,ey=(y+b)/2+20
  curve(c,pen,7.5,a,b,ex,ey);curve(c,pen,7.5,ex,ey,x,y)
  const palm=()=>ellipse(c,x,y,9,9,pen)
  if(!held)palm()
  return palm
}
function desk(c,m,t,_,working){
  for(const s of [-1,1]){
    curve(c,pen,5,144*s,-52,151*s,27)
    curve(c,pen,4,135*s,27,165*s,27)
  }
  rect(c,-146,-55,292,27,paper,pen,3)
  stroke(c,'M-162 -91 H162 L182 -54 H-182 Z',paper,pen,4)
  rect(c,-182,-54,364,11,m.chief?'#ffbb89':'#d3dfe5',pen,4)
  rect(c,-53,-83,106,23,paper,pen,3)
  for(let j=0;j<2;j++)for(let i=0;i<10;i++)rect(c,-48+10*i,-80+10*j,7,6,working&&Math.floor(t*14)%10===i?accent:slate)
  c.save();if(m.pcSide<0)c.scale(-1,1)
  curve(c,pen,7,115,-110,115,-68);curve(c,pen,5,89,-68,141,-68)
  rect(c,70,-153,90,61,paper,pen,5)
  curve(c,pen,4,107,-129,99,-121,107,-114)
  curve(c,pen,4,123,-129,131,-121,123,-114)
  curve(c,working?accent:light,4,111,-110,119,-134)
  ellipse(c,-132,-91,11,10,paper,pen,4,3);rect(c,-124,-107,29,32,paper,pen,4)
  for(let j=0;j<2;j++)curve(c,slate,2,-115+j*12,-117,-105+j*12,-123,-116+j*12,-130,-110+Math.sin(t*4)*5+j*12,-140)
  c.restore()
}
export const stick={background,chair,person,limb,desk}
