// Ink and pigment shapes are painted afresh from the current pose. Units are
// hundredths of a desk-space unit. Positive y points down the page.
const TAU=2*Math.PI,pen='#263648',milk='#fff5d9',line='#52383f9e'
// Species follow the roster's stable avatar assignment. Each crest, tail and
// secondary motion is constructed in joint space, so poses need no sprite swaps.
const spirits={
  cat:['sprout','#74c49d','#276e64','#f58c71'],
  bear:['astral','#7983c1','#3c417c','#ffd078'],
  bunny:['tide','#78c6db','#396f9b','#f9ac93'],
  penguin:['cloud','#c8dce7','#4d749e','#efa352'],
  panda:['maple','#e9a155','#b24a40','#f7d381'],
  koala:['quartz','#bc9acd','#665c9f','#88e0d1'],
  horse:['ember','#ef8475','#943958','#ffc461'],
  fox:['sprout','#eb985e','#974738','#5eb77f'],dog:['maple','#ffcb7d','#b06839','#5e91ab'],
  owl:['cloud','#a896ba','#584876','#ffc879'],mouse:['tide','#9ac6ab','#246760','#ec9ab2'],
  deer:['quartz','#e4ac79','#98603c','#a3ce89'],raccoon:['astral','#94bcc1','#416276','#edb567'],
  tiger:['ember','#efae50','#b4663b','#8ebf70'],lamb:['quartz','#f3c4c4','#af6680','#b1e2db']
}
export function spirit(m){return Object.hasOwn(spirits,m.animal)?spirits[m.animal]:spirits.bear}
const paths=new Map()
export function stroke(c,d,fill,outline=line,width=1.16){
  let p=paths.get(d)
  if(!p){p=new Path2D(d);paths.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(outline){c.lineWidth=width;c.strokeStyle=outline;c.stroke(p)}
}
export function ellipse(c,x,y,w,h,fill,outline=null,r=0,l=1.17){
  c.beginPath();c.ellipse(x,y,w,h,r,0,TAU)
  if(fill){c.fillStyle=fill;c.fill()}
  if(outline){c.strokeStyle=outline;c.lineWidth=l;c.stroke()}
}
export function curve(c,color,w,...v){
  c.lineCap='round';c.lineJoin='round';c.beginPath();c.moveTo(v[0],v[1])
  if(v.length===4)c.lineTo(v[2],v[3])
  if(v.length===6)c.quadraticCurveTo(...v.slice(2))
  if(v.length===8)c.bezierCurveTo(...v.slice(2))
  c.lineWidth=w;c.strokeStyle=color;c.stroke()
}
function flecks(c,seed,x,y,w,h,count,light=false){
  for(let j=0;j<count;j++){
    const a=seed+j*2.4,r=Math.sqrt((j+.5)/count)
    ellipse(c,x+w*r*Math.cos(a),y+h*r*Math.sin(a),.56+j%3,.42+j%2,
      light||j%3?'#fff7dd3c':'#6f47372b',null,a*.37)
  }
}
function star(c,x,y,k,color){
  c.save();c.translate(x,y);c.scale(k,k)
  stroke(c,'M0 -16 Q3 -3 13 0 Q3 3 0 16 Q-3 3 -13 0 Q-3 -3 0 -16Z',color,null)
  c.restore()
}
function crest(c,kind,tone,dark,accent,t){
  const sway=Math.sin(t*(kind==='ember'?3.94:kind==='cloud'?1.62:2.46))
  for(const s of [-1,1]){
    c.save();c.scale(s,1);c.translate(39,-24);c.rotate((kind==='tide'?.198:kind==='cloud'?.138:.074)*sway*s)
    if(kind==='sprout'){
      stroke(c,'M-24 -3 Q-10 -57 43 -53 Q40 2 1 16Z',dark)
      stroke(c,'M-6 -2 Q1 -31 35 -46 Q23 -11 -6 -2Z','#c8e36d',null)
      curve(c,'#f8e9b6',1.7,-5,-2,14,-23,26,-35)
    }else if(kind==='tide'){
      stroke(c,'M1 7 Q39 -45 59 -39 L42 -11 62 -12 36 7 49 18 3 28Z',tone)
      for(let n=0;n<3;n++)curve(c,dark,2,10,15,26,4,47-n*6,-24+n*18)
      ellipse(c,20,-4,10,6,accent,line,-.94)
    }else if(kind==='astral'){
      stroke(c,'M-16 -4 Q3 -43 49 -37 Q49 -12 32 -5 L40 3 Q11 20 -5 14Z',dark)
      stroke(c,'M-6 4 Q15 -25 37 -29 Q33 -6 -6 4Z',accent,null)
      star(c,21,-14,.52,milk)
    }else if(kind==='maple'){
      stroke(c,'M-19 5 L-21 -39 8 -31 13 -69 39 -30 55 -42 Q58 10 8 20Z',dark)
      stroke(c,'M-14 1 L11 -7 19 -43 27 -11 43 -20 29 9Z',accent,null)
    }else if(kind==='ember'){
      stroke(c,'M-16 6 Q20 -16 5 -63 Q37 -58 35 -18 Q42 -26 52 -32 Q62 8 18 14Z',dark)
      stroke(c,'M-3 0 Q26 -11 20 -39 Q40 -14 30 4Z',accent,null)
    }else if(kind==='quartz'){
      stroke(c,'M-17 5 L-3 -33 31 -55 42 -21 23 10Z',dark)
      stroke(c,'M-6 4 L8 -28 30 -48 24 -10Z',accent,null)
      stroke(c,'M30 -48 L37 -21 26 -8Z',milk,null)
      star(c,39,-47,.75,milk)
    }else{
      for(let j=0;j<3;j++)ellipse(c,13+j*9,-16+13*j,31-j*5,13,milk,line,-.61)
    }
    c.restore()
  }
  if(kind==='sprout'){
    c.save();c.translate(0,-53);c.rotate(.12*sway)
    for(let j=0;j<5;j++){c.rotate(TAU/5);ellipse(c,0,-13,10,15,accent,line)}
    ellipse(c,0,0,10,10,'#fadb72',line);c.restore()
  }else if(kind==='cloud'){
    for(let j=-1;j<=1;j++)ellipse(c,j*19,-54+Math.abs(j)*9,21,j?19:27,milk,line)
  }else if(kind==='tide'){
    stroke(c,'M-17 -44 Q-14 -71 14 -86 Q38 -63 15 -43Z',dark)
    ellipse(c,10,-69,4,8,milk,null,.3)
    for(let j=0;j<3;j++)ellipse(c,-32-j*8,-58-j*11+3*sway,6-j,6-j,'#a2e3f47a',dark)
  }else if(kind==='astral'){
    const y=-83+4*sway
    ellipse(c,0,y,38,10,null,accent,.16,4)
    star(c,-34,y-5,.84,accent);star(c,27,y+8,.65,'#fff7b5')
  }
}
function face(c,m,t,turn,blink,speak,nap){
  const [kind,tone,dark,accent]=spirit(m)
  crest(c,kind,tone,dark,accent,t)
  const shape={
    quartz:'M-59 -2 L-39 -44 0 -58 42 -44 62 -4 55 29 19 49 -18 49 -55 29Z',
    tide:'M-69 2 Q-47 -48 1 -53 Q48 -48 69 3 Q74 46 0 48 Q-74 45 -69 2Z',
    cloud:'M-57 14 Q-79 -7 -52 -26 Q-51 -54 -18 -47 Q-1 -65 22 -49 Q53 -53 56 -24 Q79 0 57 19 Q54 47 0 48 Q-52 50 -57 14Z',
    maple:'M-62 1 Q-43 -60 0 -51 Q44 -60 62 1 L73 25 53 21 55 36 32 35 Q0 66 -32 35 L-54 36 -53 22 -74 25Z',
    ember:'M-56 1 Q-48 -47 -9 -55 L-6 -71 11 -53 Q57 -40 56 11 Q42 48 0 51 Q-47 45 -56 1Z'
  }[kind]||'M-63 2 Q-60 -52 -4 -55 Q54 -58 63 0 Q75 49 0 50 Q-74 48 -63 2Z'
  stroke(c,shape,tone,pen,2)
  c.save();c.clip(paths.get(shape))
  stroke(c,'M-60 -7 Q-53 33 0 39 Q52 34 62 -7 Q74 49 0 49 Q-71 48 -60 -7Z','#4733572f',null)
  stroke(c,'M-48 -24 Q-32 -52 14 -49 Q-20 -47 -46 -18Z','#fff6db9d',null)
  flecks(c,3,1,-30,40,19,33)
  c.restore()
  c.save();c.translate(turn*11,2)
  stroke(c,'M-47 16 Q-24 10 0 -4 Q22 10 47 16 Q42 41 -1 42 Q-44 40 -47 16Z',milk,null)
  if(kind==='astral'||kind==='quartz')star(c,0,-26,1,accent)
  else for(let j=-1;j<=1;j++)ellipse(c,j*12,-24+Math.abs(j)*4,3.6,7,kind==='sprout'?dark:milk,null,.412*j)
  for(const s of [-1,1]){
    const x=s*(kind==='tide'?31:kind==='ember'?21:26)
    if(nap||blink)curve(c,pen,3.1,x-8,1,x,9,x+8,1)
    else{
      if(kind==='maple'||kind==='ember')curve(c,pen,2.7,x-s*7,-14,x+s*5,-19)
      ellipse(c,x,0,kind==='cloud'?10.8:9.7,kind==='cloud'?10.4:13.8,pen,null,-s*.15)
      ellipse(c,x,4,6.9,7.9,dark)
      ellipse(c,x-2.9,-5.3,3.8,4,'#fff')
      ellipse(c,x+3,5.3,1.7,1.9,milk)
    }
    for(let n=0;n<3;n++)ellipse(c,x+s*(9+n*5),16,1.8,4,'#de704ba9',null,.39)
  }
  if(kind==='cloud')stroke(c,'M-12 17 Q0 8 12 17 L0 26Z',accent,pen,1.4)
  else if(speak)ellipse(c,0,20,6,4+5*Math.abs(Math.sin(t*11)),pen)
  else if(kind==='tide'||kind==='sprout')curve(c,pen,2.35,-9,16,0,26,10,16)
  else{curve(c,pen,2.3,-11,16,-6,23,0,17);curve(c,pen,2.3,0,17,5,23,11,16)}
  c.restore()
}
export function person(c,m,t,pose,state,turn=0){
  const {stand=0,pace=0,step=0,nod=0,forward=0,visit=false}=pose
  const stride=pace*Math.sin(step),working=state==='running'&&!visit,rest=state==='idle'&&!visit
  const nap=rest&&Math.cos(t*.82)>.1
  const [kind,tone,dark,accent]=spirit(m)
  const x=6*stride+turn*6+(working?2*Math.sin(t*3):0)
  const y=-134-stand*26+3*Math.sin(t*2.16)+4*Math.abs(stride)+(nap?6:0)
  const coat=m.color||(m.variant?[dark,tone,accent][(m.variant-1)%3]:tone)
  c.save();c.translate(x,y);c.scale(turn<0?1:-1,1)
  const v=4*Math.sin(t*2.62)+pace*7
  curve(c,pen,17,29,62,94,102,83,23+v)
  curve(c,dark,14,29,62,94,102,83,23+v)
  if(kind==='astral'||kind==='quartz')star(c,84,20+v,1.56,accent)
  else if(kind==='cloud'||kind==='tide')ellipse(c,88,20+v,18,16,milk,line)
  else {
    c.translate(85,25+v);c.rotate(.25*Math.sin(t*2.6))
    stroke(c,'M-4 8 Q-27 -20 3 -38 Q21 -5 -4 8Z',kind==='sprout'?dark:accent)
  }
  c.restore()
  for(const s of [-1,1]){
    const tx=s*(23+stride*24),ty=19-stand*14-pace*Math.max(0,s*Math.cos(step))*25
    curve(c,dark,26,x+s*18,y+72,x+s*23+12*stride,y+101,tx,ty-10)
    ellipse(c,tx+turn*6,ty-5,18,11,tone,pen)
    ellipse(c,tx,ty-1,12,6,milk,null)
  }
  c.save();c.translate(x,y)
  stroke(c,'M-31 -8 Q-68 57 -38 93 Q-13 114 30 99 Q70 75 34 -6Z',coat,pen,2)
  ellipse(c,0,52,34,46,milk,line)
  if(kind==='quartz'||kind==='astral')star(c,0,56,1.28,accent)
  flecks(c,14,1,46,29,37,31)
  for(let j=-2;j<=2;j++)ellipse(c,j*14,7-j*j*2,13,16,accent,line,j*-.43)
  ellipse(c,0,13,10,10,dark,pen)
  star(c,0,13,.52,milk)
  const breathe=.04*Math.sin(2.81*t)
  c.translate(turn*6+forward*10,-53+nod*8+(working?4:0)+(nap?8:0))
  c.rotate((nap?-.169:0)+turn*.071+breathe+stride*.058+nod*.089+(pose.motion?.tilt||0)*Math.PI/180)
  face(c,m,t,turn,Math.cos(t*2.06)>.99,visit&&Math.abs(nod)>.068,nap)
  c.restore()
  return {x,y,turn,coat,hand:tone,working,rest,stand,pace,stride}
}
export function limb(c,p,s,px,py,withPage,exchange=0){
  // A torso turning into profile brings its far shoulder forward.
  const sx=p.x+s*31*(1-1.73*exchange),sy=p.y+20-7*exchange
  const dx=px-sx,dy=py-sy,bend=Math.max(3,Math.min(28,36-Math.hypot(dx,dy)*.34))
  const ex=sx+.44*dx+s*(1-2*exchange)*bend,ey=sy+.58*dy+bend*(.89+.431*exchange)
  curve(c,line,23,sx,sy,ex,ey,px,py)
  curve(c,p.coat,21,sx,sy,ex,ey,px,py)
  curve(c,'#fff8e138',4,sx-3,sy,ex-4,ey,px-3,py)
  const r=Math.atan2(py-ey,px-ex)
  ellipse(c,px-Math.cos(r)*9,py-Math.sin(r)*9,11,5,'#e7c8a0',line,r+Math.PI/2)
  const palm=()=>{ellipse(c,px,py,11,9.7,p.hand,line,r);ellipse(c,px-s*5,py-5,5,4,p.hand)}
  if(!withPage)palm()
  return palm
}
export function preview(c,t,actor={}){
  c.clearRect(0,0,312,264)
  c.save();c.translate(156,247);c.scale(.75,.75)
  const p=person(c,{animal:'cat',seed:1,variant:0,...actor},t,{stand:1,step:t*7,pace:t?.77:0},'unknown',.5)
  for(const s of [-1,1])limb(c,p,s,s*47-s*p.stride*26,-76,false)
  c.restore()
}
