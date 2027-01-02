import {drawMark} from './marks.js'
// Quantise the edges in physical pixels, never downsample a perspective render.
// Adjacent sprite cells share the very same edge on fractional-DPR displays.
import {panorama,tintWindow,weatherMotion} from './landscape.js'
const edge='#4a2b35',line='#855032',amber='#ffca62',snow='#ffefd1',oak='#bf7540',ink='#292137'
const hair=['#91412f','#513746','#d68038','#5b4037','#63333f','#b75331','#614875']
const shirts=['#538478','#bf5654','#4478a1','#8f5685','#ba532e','#497873','#496196']
export function snap(a,u,d){return Math.round(a*u+d)}
function grid(c,draw){
  const {a,d,e,f}=c.getTransform()
  c.save();c.resetTransform()
  const r=(x,y,w,h,color)=>{
    const left=snap(x,a,e),top=snap(y,d,f)
    c.fillStyle=color
    c.fillRect(left,top,snap(x+w,a,e)-left,snap(y+h,d,f)-top)
  }
  draw(r);c.restore()
}
function background(c,w,h,night,t,home,v,wall,view,frame){
  const ph=Math.round(home?Math.min(h*.4,w*.36):Math.min(w*.396,h*.42,Math.max(h*.27,wall*.99)))
  const img=panorama(view,'field')
  c.fillStyle='#92cec7';c.fillRect(0,0,w,h)
  if(img){
    // Crop vertically in wide rooms so cottages retain their original pitch.
    const depth=Math.min(img.height,img.width*ph/w)
    c.drawImage(img,0,(img.height-depth)*.52,img.width,depth,0,0,w,ph)
  }
  c.save();c.beginPath();c.rect(0,0,w,ph);c.clip()
  tintWindow(c,w,ph,v,night,'pixel');weatherMotion(c,w,ph,v,t)
  c.restore()
  const q=Math.max(1,Math.round(Math.min(w/560,h/250)))
  const W=w/q,H=h/q,P=ph/q
  c.save();c.scale(q,q)
  grid(c,r=>{
    r(0,P,W,H,'#aa6942')
    for(let j=0;P+7+13*j<H;j++){
      const y=P+7+j*13
      for(let k=-1;k*64<W;k++){
        const x=64*k+(j%3)*20
        r(x,y,63,12,['#e7b277','#edba81','#eab47a','#e3a771'][(k*17+j*11+100)%4])
        r(x,y,63,1,'#f9d49a')
        for(let i=0;i<4;i++){
          const n=(i*107+93*j+35*k+351)%48
          r(x+2+n,y+3+2*i,3+n%10,1,i%2?'#da9d66':'#f4c889')
        }
        if((j+k)%3===0){r(x+34,y+4,4,2,'#bd8158');r(x+33,y+5,6,1,'#bd8158')}
      }
    }
    // Continuous boards carry the clock and signs. The two side windows stay clear.
    if(frame){
      const a=Math.floor(frame.left/q),b=Math.ceil(frame.right/q)
      r(a,0,b-a,P,oak)
      for(let j=0;j<P;j+=15){
        r(a,j,b-a,14,j%2?'#dfa065':'#dc995d')
        r(a,j,b-a,1,'#f5c086')
      }
    }
    // timber lintel, mullions and pots on a broad window sill
    r(0,0,W,6,edge);r(0,0,W,4,oak);r(0,1,W,1,amber)
    for(const x of [3,Math.floor(frame?frame.left/q-10:W*.324),Math.floor(frame?frame.right/q:W*.673),W-12]){
      if(x<0||x>W-9||frame&&(x+9>frame.left/q+1&&x<frame.right/q-1))continue
      r(x,2,9,P,edge);r(x+1,2,7,P,oak);r(x+2,2,1,P,snow)
      for(const y of [3,P-9]){r(x-2,y,13,6,line);r(x-2,y+2,13,1,amber)}
    }
    r(0,P-1,W,10,'#633831');r(0,P-2,W,6,oak);r(0,P-2,W,2,'#fed282')
    for(const x of [W*.075,W*.86,W*.904]){
      if(frame&&x+7>frame.left/q&&x-7<frame.right/q)continue
      r(x-6,P-10,12,8,edge);r(x-5,P-9,10,6,'#c2623a');r(x-7,P-11,14,3,line)
      for(let i=0;i<3;i++){
        const X=x-3+3*i,Y=P-20+i%2*4
        r(X,Y,1,9,'#376145');r(X-3,Y+3,4,3,'#54983d');r(X+1,Y+6,4,2,'#85aa30')
        r(X-2,Y-1,5,3,i?amber:snow);r(X-1,Y-2,3,5,i?amber:snow);r(X,Y,1,1,oak)
      }
    }
  })
  c.restore()
}
function chair(c,m){
  grid(c,r=>{
    r(-162,20,324,15,'#83463055');r(-140,36,280,6,'#97572c50')
    for(const s of [-1,1])r(s*54-8,-145,16,163,line)
    r(-60,-141,120,48,edge);r(-54,-135,108,36,m.chief?'#ab4f31':'#53846f')
  })
}
function person(c,m,t,pose,state,turn){
  const {stand=0,step=0,pace=0,visit=false,nod=0}=pose
  const work=state==='running'&&!visit,rest=state==='idle'&&!visit
  const stride=pace*Math.sin(Math.round(step*4/Math.PI)*Math.PI/4)
  const idx=m.styleIndex??0,k=idx%7,coat=m.color||m.accent||shirts[k],skin=['#ffc48b','#f4b37d','#d6885c'][idx%3]
  const x=6*Math.round(turn*2+stride-(pose.motion?.tilt||0)/14),y=6*Math.round(-24-5*stand+nod*2+Math.abs(stride)+(rest?.5:0)+.58*Math.sin(t*2))
  const hat=m.chief||k===4
  c.save();c.translate(x,y);c.scale(6,6)
  grid(c,r=>{
    const h=hair[k],face=Math.round(2*turn)
    for(const s of [-1,1]){
      const X=s*4+Math.round(s*stride*3),Y=Math.round(-y/6-4-Math.max(0,stride*s)*3)
      r(X-3,9,6,Y-6,edge);r(X-2,9,4,Y-7,'#425073')
      r(X-4,Y,8,4,edge);r(X-3,Y,6,2,line)
    }
    r(-6,0,12,13,edge);r(-7,2,14,8,edge);r(-6,2,12,7,coat);r(-5,9,10,2,'#36647a')
    for(const s of [-1,1]){r(s*3-1,1,2,6,'#426587');r(s*3-1,5,2,1,amber)}
    r(-3,6,6,5,'#447198');r(-2,7,4,1,'#89b6bb')
    if(m.leadFace){
      // Align the lowest painted row with the collar even for cropped masks.
      const foot=m.leadFace.reduce((n,row,j)=>/[1-5e]/.test(row)?j:n,15)
      r(-3,-3,6,4,ink);r(-2,-2,4,3,coat)
      const blink=Math.cos(t*2)>.96||rest&&Math.sin(t)>0
      const colors={1:ink,2:coat,3:snow,4:amber,5:'#e6765e',e:ink}
      m.leadFace.forEach((row,j)=>{
        for(let i=0;i<16;i++){
          const code=row[i]
          if(code!=='.')r(i-8+face,j-foot-1,1,1,code==='e'&&blink&&j>0&&m.leadFace[j-1][i]==='e'?coat:colors[code])
        }
      })
      return
    }
    r(-7,-17,14,17,ink);r(-9,-15,18,12,ink);r(-10,-12,20,7,edge)
    r(-6,-18,12,3,ink);r(-7,-15,14,12,h);r(-8,-14,16,9,h)
    r(-7,-9,14,6,skin);r(-6,-4,12,3,skin)
    r(-5,-12,10,4,skin);r(-6,-12,5,2,h);r(-5,-11,2,3,h);r(4,-12,2,3,h)
    r(-6,-15,7,1,'#ffdf9d90');r(2,-16,3,2,'#ffdf9d66')
    for(const s of [-1,1]){
      const X=face+4*s-1
      r(X,-8,2,Math.cos(t*2)>.96||rest&&Math.sin(t)>0?1:3,ink)
      r(s*5-1,-5,3,1,'#ee8561')
      if(!hat&&k%3===2){r(s*8-1,-13,3,12,ink);r(s*8,-12,1,10,h)}
    }
    r(face-1,-3,3,1,'#a45139')
    if(idx>=7)for(const s of [-1,1]){
      r(face+4*s-3,-10,6,6,edge);r(face+4*s-2,-9,4,4,'#e0ece5');r(face+4*s,-8,1,3,ink)
      r(face-1,-9,2,1,edge)
    }
    if(idx===14){r(-5,-22,10,6,edge);r(-4,-21,8,6,coat)}
    if(hat){
      r(-7,-21,14,7,edge);r(-6,-22,12,2,edge);r(-6,-21,12,7,amber)
      r(-4,-20,7,1,snow);r(-7,-17,14,2,m.chief?'#b24b32':'#336858')
      r(-11,-15,22,3,edge);r(-10,-15,20,2,'#f2b849');r(-9,-15,17,1,snow)
    }else if(k%3===2){
      r(4,-16,5,3,'#ffe6cd');r(5,-17,3,5,'#ffe6cd');r(6,-15,1,1,amber)
    }else if(k%3===1){
      r(-6,-19,12,6,edge);r(-8,-16,16,4,edge);r(-9,-15,16,3,coat);r(-6,-18,12,4,coat)
      r(-10,-13,20,2,ink);r(-10,-14,18,2,snow)
    }else{
      r(-10,-13,3,7,'#285162');r(7,-13,3,7,'#285162');r(8,-11,2,4,'#4aa799')
    }
  })
  c.restore()
  return {x,y,coat,skin,stride,working:work,stand,pace}
}
function limb(c,p,s,x,y,held,k=0){
  const a=p.x+s*31*(1-1.84*k),b=p.y+21
  grid(c,r=>{
    for(const [rad,col] of [[14,edge],[9,p.coat]]){
      const len=Math.ceil(Math.hypot(x-a,y-b)/6)
      for(let j=0;j<=len;j++){
        const u=j/(len||1)
        const X=a+(x-a)*u+Math.sin(u*Math.PI)*s*12,Y=b+(y-b)*u+Math.sin(u*Math.PI)*9
        r(6*Math.round(X/6)-rad,6*Math.round(Y/6)-rad,rad*2,rad*2,col)
      }
    }
  })
  const palm=()=>grid(c,r=>{r(x-14,y-13,28,26,edge);r(x-10,y-9,20,18,p.skin);r(x-6,y-9,10,4,snow)})
  if(!held)palm()
  return palm
}
function desk(c,m,t,_,working,mark){
  grid(c,r=>{
    for(const s of [-1,1]){
      r(s*139-15,-46,30,78,edge);r(s*139-10,-46,19,71,line);r(s*139-7,-34,6,54,oak)
    }
    r(-152,-44,304,41,edge);r(-144,-43,288,32,line)
    r(-178,-96,356,60,edge);r(-172,-90,344,47,oak);r(-168,-90,332,30,'#f3b358')
    r(-168,-90,332,6,'#ffd994');r(-168,-57,335,6,line)
    for(let j=0;j<3;j++)r(-42-j*13,-36+j*9,84+j*26,5,'#cb8641')
    r(-53,-85,106,26,edge)
    for(let i=0;i<10;i++)for(let j=0;j<2;j++)r(-48+i*10,-81+j*10,7,7,i===Math.floor(t*15)%10&&working?amber:snow)
    const x=m.pcSide<0?-107:107
    r(x-25,-90,50,22,edge);r(x-32,-76,64,6,line)
    r(x-47,-159,94,69,ink);r(x-41,-153,82,58,'#36605c');r(x-35,-150,70,49,'#47837d')
    r(x+25,-105,6,5,working?'#93f59d':edge)
    r(-x-22,-111,44,33,edge);r(-x-17,-106,34,22,'#ad5135');r(-x-6,-137,6,30,'#417640')
    r(-x,-132,18,11,'#578d4b');r(-x-18,-123,16,11,'#8dc252')
    for(const s of [-1,1])r(-x-3+s*8,-143,14,13,amber)
    r(-x-8,-150,16,28,amber);r(-x-6,-142,12,10,line)
  })
  drawMark(c,mark,m.pcSide<0?-107:107,-125,40,snow)
}
function letter(c,p){
  c.save();c.globalAlpha=p.alpha
  grid(c,r=>{
    const x=p.x-p.w/2,y=p.y-p.h/2,u=p.w/18
    r(x,y,p.w,p.h,edge);r(x+u,y+u,p.w-2*u,Math.max(0,p.h-2*u),snow)
    for(let i=0;i<8;i++)for(const s of [-1,1])r(p.x+s*(7-i)*u-u*.5,y+p.h*(.13+i*.05),u*1.35,p.h*.11,oak)
    r(p.x-u*1.4,p.y-p.h*.06,u*2.8,p.h*.29,'#b2382d')
  })
  c.restore()
}
export const village={background,chair,person,limb,desk,letter}
