import {t as tr} from './i18n.js'
import {palette,inscription} from './fixtures.js'
import {placement,diagnostic,dialPalette,badgeAnchor} from './placement.js'
import {deskPost} from './identity.js'
import {monitorMark,setDesign,clearSet,furniture,lighting} from './spaces.js'
import {courier} from './visit.js?intro=1'
import {T,PI,painter,exterior,tau,random,group,mesh,box,ball,cyl,ring,tube,texture,picture,shade,bake,leaf,plant,flower,books,label,cream,black,gold,oak} from './art.js'
import {character} from './models.js'
import {parts,scenery} from './skin-model.js'
import {player} from './motion.js'
import {costume} from './skin.js'
import {environment} from './atmosphere.js'
import {framing,clockAngles,validLook,looks,profile} from './layout.js'
const wood=0xedb77f, dark=0x945333, pine=0x225f58, honey=0xc67d49
import {storybook} from './paper.js'
import {updateSky} from './landscape.js'
import {drift} from './atmosphere.js'
function coffee(p,x,y,z,c,steam){
  const g=group(p,x,y,z)
  g.userData.shadow=shade(p,x,y+.007,z,.59,.5)
  cyl(g,c,0,.161,0,.154,.309,.14)
  ring(g,cream,0,.312,0,.146,.017).rotation.x=PI/2
  cyl(g,0x754129,0,.313,0,.131,.01)
  ring(g,c,.162,.169,0,.096,.031)
  if(steam)for(let j=0;j<2;j++){
    let w=tube(g,new T.MeshBasicMaterial({transparent:true,opacity:.39,color:0xfffcef,depthWrite:false}),
      [[0,0,0],[.033,.089,0],[-.017,.173,0],[.032,.255,0]],.014)
    steam.push(w)
  }
  bake(g)
  return g
}
function lamp(p,x,y,z,c){
  let g=group(p,x,y,z)
  if(x>0)g.scale.x=-1
  cyl(g,c,0,.055,0,.2,.102,.235)
  tube(g,gold,[[0,.1,0],[-.06,.68,0],[.09,1.003,0],[.311,1.013,0]],.034)
  const cap=group(g,.364,.952,0);cap.rotation.z=.5
  cyl(cap,c,0,0,0,.137,.341,.291)
  ball(cap,c,0,.153,0,.138,.11,.14)
  cyl(cap,0xffce76,0,-.169,0,.29,.027)
  ball(cap,new T.MeshBasicMaterial({color:0xfff7b0}),0,-.18,0,.131,.092,.131)
}
function computer(p,m,chief,sign){
  const c=m.pc
  const stand=chief||['koala','cat','horse'].includes(m.animal)
  const base=group(p,sign*(chief?1.299:1.237),1.02,1.814)
  base.rotation.y=.249*sign
  const wide=chief?1.439:1.234
  shade(base,0,.012,.05,wide*1.4,.88)
  const off=stand?.139:0
  if(stand){
    box(base,c,0,.04,.059,.664,.074,.475,.04)
    box(base,c,0,.237,.081,.209,.406,.072,.032)
  }else{
    box(base,c,0,.041,-.358,wide,.078,.96,.045)
  }
  const screen=group(base,0,.495+off,.021)
  screen.rotation.x=.13
  box(screen,c,0,0,0,wide,.889,.146,.069,3)
  box(screen,0x2e4238,0,-.006,-.071,wide-.072,.817,.031,.015)
  box(screen,0x5d6a60,0,-.006,-.089,wide-.125,.769,.014)
  for(let i=0;i<5;i++)box(screen,i%2?0xc5e1d6:gold,-.139,.24-.107*i,-.099,.75-.08*i,.025,.01)
  const mark=monitorMark(screen,.048,.081)
  ball(screen,0xa0f5b0,wide*.409,-.348,.074,.024,.019,.012)
  const keyboard=group(p,.012,1.035,.924)
  box(keyboard,cream,0,.027,0,1.09,.069,.398,.031)
  for(let i=0;i<9;i++)for(let j=0;j<3;j++)
    box(keyboard,0x8b9a94,i*.114-.458,.07,-.11+j*.113,.081,.033,.077)
  ball(keyboard,cream,-sign*.63,.04,0,.091,.06,.134)
  return mark
}
export function desk(p,m,i,steam){
  const seat=group(p),warm=group(p),set=group(p),custom=group(seat)
  const old=classicDesk(warm,m,i,steam)
  seat.add(old.seat)
  p.add(old.mug,old.mug.userData.shadow)
  let mode='grove',detail,update=old.mark,key=''
  return {seat,mug:old.mug,mark(next){
    if(next===key)return
    key=next;update(key)
  },dress(id,model=m){
    if(mode===id&&detail===model.parts)return
    mode=id;detail=model.parts
    warm.visible=old.seat.visible=id==='grove'
    clearSet(set);clearSet(custom)
    update=warm.visible?old.mark:furniture(set,custom,m,i,id)
    update(key)
    if(detail?.desk)parts(set,detail.desk,model,...badgeAnchor(m.chief))
  }}
}
function classicDesk(p,m,i,steam){
  const chief=m.chief,sign=m.pcSide
  const w=chief?4.39:3.56
  const metal=0x607180, cool=0xf4f6f4
  shade(p,0,.035,1.207,w*1.51,3.39,.39)
  shade(p,0,.031,-.12,2.7,2.2,.39)
  const seat=group(p)
  const chair=chief?pine:0x546579
  box(seat,chair,0,.68,-.124,1.409,.31,1.131,.149)
  box(seat,chair,0,chief?1.52:1.184,-.684,chief?1.812:1.47,chief?2.126:1.474,.352,.164)
  box(seat,chief?0x328876:0x718698,0,chief?1.56:1.214,-.482,chief?1.627:1.314,chief?1.904:1.222,.161,.077)
  cyl(seat,metal,0,.339,-.113,.112,.602)
  for(let j=0;j<5;j++){
    const wheel=group(seat,0,.139,-.114)
    wheel.rotation.y=j*tau/5
    box(wheel,metal,0,0,.342,.084,.084,.686,.037)
    ball(wheel,0x908673,0,-.051,.657,.073,.085,.095)
  }
  for(let s of [-1,1]){
    const x=s*(w/2-.209)
    box(seat,chair,s*.724,.934,-.113,.167,.18,.772,.082)
    box(seat,metal,s*.707,.798,.019,.092,.363,.091,.021)
    box(p,chief?dark:cool,x,.492,1.371,.14,.953,1.176,.034)
    box(p,metal,x,.071,1.371,.143,.074,1.176,.023)
    shade(p,x,.039,1.371,.551,2.064)
  }
  box(p,chief?dark:0xd3b198,0,.923,1.348,w,.14,1.78,.052)
  box(p,chief?0xce8e5e:0xfffcf5,0,.994,1.342,w+.029,.097,1.812,.046)
  if(chief){
    box(p,dark,0,.55,2.036,w-.28,.785,.154,.047)
    box(p,pine,0,.553,2.122,w-.397,.666,.044,.018)
    if(m.zone){
      box(p,gold,0,.56,2.155,1.275,.44,.066,.033)
      box(p,0x2e4238,0,.56,2.198,1.19,.363,.031,.015)
      label(p,0,.557,2.216,.995,.33,m.zone,'#ffe3a2',152)
    }
    box(p,pine,0,1.045,1.323,2.964,.018,1.358,.009)
    books(p,-1.709,1.052,.933,.903,2)
    lamp(p,-1.798,1.054,1.688,pine)
  }else{
    box(p,0xdddacd,0,.609,2.012,w-.483,.508,.091,.043)
    box(p,m.zoneColor,0,.621,2.07,w-.554,.465,.056,.026)
    if(m.zone)label(p,0,.619,2.102,1.74,.313,m.zone,'#ffffff',139)
    box(p,0xe5e7e1,0,1.043,1.269,2.211,.012,1.194,.005)
    if(i===1)plant(p,-1.419,1.049,1.766,.528,cream,6)
    else if(i===2)books(p,1.345,1.05,1.692,.78,2)
    else{
      box(p,m.pc,-sign*1.314,1.086,1.704,.61,.074,.754,.032).rotation.y=.097
      box(p,0x566975,-sign*1.171,1.144,1.705,.052,.055,.577,.021).rotation.y=.107
    }
  }
  const mark=computer(p,m,chief,sign)
  const mug=coffee(p,-sign*1.031,1.053,1.355,m.pc,steam)
  bake(p,[seat,mug]);bake(seat)
  return {seat,mug,mark}
}

// A bevelled backing, skin-specific hardware and a replaceable printed face.
// The mesh belongs to the wall or desk so the camera, yaw and depth buffer apply.
function mount(parent,custom,kind,x,y,z,width,height,text,chief=false,angle=0){
  const style=custom.style
  const frame=group(parent,x,y,z),post=kind==='post',readout=kind==='progress'
  frame.rotation.z=angle
  if(post)frame.rotation.x=-.15
  const [,,trim,edge,rim]=palette(style,custom)
  const color=hex=>Number.parseInt(hex.slice(1),16)
  const depth=Math.min(post?.154:.24,height*.24)
  const radius=Math.min(depth*.45,height*({studio:.025,anime:.018,toy:.084}[style]||.069))
  box(frame,color(edge),0,-height*.027,-depth*.7,width*1.028,height*1.046,depth,radius)
  box(frame,color(rim),0,0,-depth*.32,width*1.014,height*1.017,depth*.62,radius*.64)
  if(style==='toy'){
    for(const side of [-1,1])for(const m of [1,2]){
      cyl(frame,color(m===1?trim:rim),side*width*(m===1?.21:.365),height*.533,-depth*.56,
        Math.min(width*.041,depth*.42),height*.108)
    }
  }else if(style==='meadow'){
    for(const s of [-1,1]){
      const x=s*width*.504
      box(frame,color(trim),x,0,0,height*.125,height*.125,depth*.54,.01).rotation.z=PI/4
      if(!post){
        box(frame,color(trim),x,height*.13,-depth*.45,height*.037,height*.89,depth*.5)
        ball(frame,color(trim),x,height*.62,-depth*.45,height*.054)
      }
    }
  }else if(style==='anime'){
    box(frame,color(trim),-width*.483,0,0,height*.073,height*1.079,depth*.4).rotation.z=-.206
  }else if(style==='studio'){
    // Separate aluminium mounting tabs keep the plate attached to the timber lip.
    for(const s of [-1,1])box(frame,0x919a9a,s*width*.367,height*.35,-depth*.8,width*.046,height*.62,depth*.44,.008)
  }else{
    for(const s of [-1,1])ball(frame,color(trim),s*(width*.5-height*.142),height*.023,.008,height*.035,height*.035,.019)
  }
  bake(frame)
  const H=192,W=Math.max(128,Math.round(H*width/height))
  const map=texture(W,H,c=>inscription(c,style,kind,text,W,H,{},chief,custom))
  const front=picture(frame,map,0,0,.004,width,height,false,true)
  front.material.alphaTest=.26
  front.material.transparent=false
  front.material.depthWrite=true
  // The ink-outline pass otherwise strokes the counters of every small glyph.
  // Store a face flag in its offscreen alpha, with normal depth testing.
  if(style==='anime'||style==='meadow'){
    front.material.transparent=true
    front.material.opacity=.75
    front.material.blending=T.NoBlending
  }
  let previous=''
  return {frame,update(info){
    if(!readout)return
    const key=JSON.stringify(info)
    if(previous===key)return
    previous=key
    const c=map.image.getContext('2d')
    c.clearRect(0,0,W,H)
    inscription(c,style,kind,info.stage,W,H,info,false,custom)
    map.needsUpdate=true
  }}
}
function clock(p,board){
  const scale=board.diameter/(1.238*board.unit)
  const y=board.y+scale*.12*Math.tan(PI/6)-board.clockY/(board.unit*Math.cos(PI/6))
  const g=group(p,-board.offset/board.unit,y,board.z)
  g.scale.set(scale,scale/Math.cos(PI/6),scale)
  const custom=board.custom.clock,style=custom.style
  const [face,ink,trim]=dialPalette(style,custom).map(hex=>parseInt(hex.slice(1),16))
  if(custom.shape==='square'){
    box(g,trim,0,0,0,1.238,1.238,.14,.055)
    box(g,face,0,0,.081,1.08,1.08,.033,.026)
  }else{
    cyl(g,trim,0,0,0,.619,.14,.619,style==='toy'?12:56).rotation.x=PI/2
    if(style==='meadow')ring(g,gold,0,0,.086,.566,.022)
    if(style==='toy')for(const s of [-1,1])for(const u of [-1,1])ball(g,0xffc454,s*.425,u*.425,.063,.065)
    cyl(g,face,0,0,.081,.54,.033,.54,56).rotation.x=PI/2
  }
  for(let i=0;i<12;i+=custom.ticks===4?3:1){
    let a=i*PI/6
    box(g,ink,.451*Math.sin(a),.451*Math.cos(a),.115,.041,i%3?.055:.102,.03).rotation.z=-a
  }
  ball(g,0xe16946,0,0,.184,.065)
  let hands=[.242,.349].map((len,i)=>{
    let hand=group(g,0,0,.147+i*.031)
    box(hand,ink,0,len*.46,0,i?.058:.074,len,.03,.012)
    return hand
  })
  return hands
}
function room(p,span,wallZ,depth,brand,board){
  // Continuous pale oak flooring and a plain acoustic wall, with glazing on either side.
  const textureFloor=texture(1536,1536,(c,W,H)=>{
    c.fillStyle='#d7c6b5';c.fillRect(0,0,W,H)
    for(let j=0;j<10;j++)for(let i=-1;i<2;i++){
      const x=i*768+(j%3)*256,y=j*153.6
      c.fillStyle=['#e6d8c6','#eadcc9','#e8d9c6','#e7d7c5'][Math.floor(random()*4)]
      c.fillRect(x,y,767,152.4)
      for(let k=0;k<42;k++){
        c.fillStyle=k%2?'#9b806709':'#fff8e817'
        c.fillRect(x+random()*360,y+random()*151,random()*396,random()*3)
      }
    }
  })
  textureFloor.wrapS=textureFloor.wrapT=T.RepeatWrapping
  textureFloor.repeat.set(14,15)
  const length=Math.max(220,2*(depth+12))
  textureFloor.repeat.y*=length/220
  const floor=mesh(p,new T.PlaneGeometry(164,length),new T.MeshLambertMaterial({map:textureFloor}),0,0,10)
  floor.rotation.x=-PI/2
  const wall=group(p,0,0,wallZ)
  const backdrop=group(wall),set=group(p)
  box(backdrop,0xe6ebe7,0,12,-.415,148,24,.5)
  box(backdrop,0xc1cdc9,0,.097,-.106,148,.21,.163,.028)
  const sky=[exterior('grove'),exterior('grove',1,true)],glass=[]
  for(let s of [-1,1]){
    const edge=3.83,ww=12.72
    const win=picture(backdrop,sky[0],s*(edge+ww/2),2.616,-.087,ww,3.485,false,true)
    glass.push(win)
    for(let i=0;i<6;i++)box(backdrop,0xfffefa,s*(edge+i*2.56),2.655,-.017,.105,3.63,.185,.014)
    box(backdrop,0xffffff,s*(edge+ww/2),.842,.045,ww+.265,.173,.471,.031)
    box(backdrop,0xe3e9e8,s*(edge+ww/2),3.863,.043,ww+.046,.793,.122,.026)
    // One low bank of closed office storage. Keep walking routes clear.
    if(board.width<620)continue
    const cabinetScale=board.cabinet/board.unit
    const bay=s===1?board.printerX:-board.bookX
    const g=group(wall,s*(bay/board.unit-.29*cabinetScale),0,.421*cabinetScale)
    g.scale.setScalar(cabinetScale)
    box(g,0xb6bfb3,0,.513,0,2.35,.994,.752,.04)
    box(g,wood,0,1.018,0,2.427,.076,.823,.022)
    for(let j of [-1,0,1]){
      box(g,0xf3f4f2,j*.768,.572,.407,.748,.863,.082,.02)
      box(g,0x869791,j*.768,.838,.462,.171,.037,.037,.016)
    }
    if(s===1){
      const printer=group(g,.29,1.086,0)
      box(printer,0x908673,0,.166,0,.996,.336,.591,.051)
      box(printer,0xf9f7ed,0,.367,-.056,1.017,.217,.577,.039)
      box(printer,0x5d6a60,0,.172,.304,.745,.11,.041,.019)
      box(printer,0xf9f7ed,0,.139,.409,.599,.017,.207)
      ball(printer,0x51ce97,.426,.277,.294,.028)
    }else{
      for(let n=0;n<4;n++){
        box(g,[0x688799,0x3e5a57,0xdebb82,0x549673][n],-.602+n*.208,1.421,0,.192,.712,.464,.012)
        box(g,0xfdfdf8,-.602+n*.208,1.498,.235,.108,.203,.018)
      }
    }
  }
  backdrop.scale.x=Math.max(Math.max(board.lEdge,board.rEdge)/(3.83*board.unit),board.width/(32.8*board.unit))
  backdrop.scale.y=Math.max(1,(board.base-.4)/3.78)
  const hands=clock(wall,board)
  const u=board.unit,vertical=u*Math.cos(PI/6)
  let readout
  if(!['ink','pixel','court','orbit'].includes(board.style)){
    mount(wall,board.custom.sign,'sign',board.signX/u,board.y-board.signY/vertical,board.z,
      board.sign/u,board.signH/vertical,brand)
    readout=mount(wall,board.custom.progress,'progress',board.rightX/u,board.y-board.panelY/vertical,board.z,
      board.panel/u,board.panelH/vertical,'')
  }
  bake(backdrop);bake(wall,[backdrop,...hands])
  let current,afterDark
  function decorate(view,night){
    if(current===view&&afterDark===night)return
    current=view;afterDark=night
    backdrop.visible=floor.visible=view.room==='grove'
    for(const tex of sky)tex.userData.view=backdrop.visible?view:null
    clearSet(set)
    if(backdrop.visible)environment(set,view.props,null,wallZ,night,board)
    else if(!view.flat)setDesign(set,view.room,{wallZ,night,view,board})
    scenery(set,view.model,wallZ,board)
  }
  return {sky,glass,hands,readout,decorate,set,pin:new T.Vector3(board.x,board.y,wallZ+board.z)}
}
export function makeScene(canvas,bubbles,choose,staff,brand,plates=[]){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-9,9,6,-6,.1,240)
  scene.background=new T.Color(0xaddcc0)
  const warm=new T.HemisphereLight(0xffffff,0xf1f5ff,2.13)
  const key=new T.DirectionalLight(0xfffefc,1.55)
  key.position.set(-6,12,7)
  key.target.position.set(0,0,3)
  key.castShadow=true
  Object.assign(key.shadow.camera,{left:-17,right:17,top:18,bottom:-18,near:.5,far:64})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(2048,2048)
  key.shadow.bias=-.0004;key.shadow.normalBias=.015
  const rim=new T.DirectionalLight(0xf2f8ff,1.18)
  rim.position.set(3,4,-6)
  scene.add(warm,key,key.target,rim)
  const world=group(scene), moving=[],steam=[],stations=[]
  staff.forEach((m,i)=>{
    const g=group(scene)
    const furniture=desk(group(g),{...m,zone:plates[i]?'':m.zone},i,steam)
    const {seat:chair,mug}=furniture
    const toy=character(g,m,i,mug)
    stations.push({g,m,toy,chair,furniture,post:group(g),bubble:bubbles[i],point:new T.Vector3(),state:'unknown'})
    const deskHit=new T.Mesh(new T.BoxGeometry(m.chief?4.2:3.3,1.06,1.67),new T.MeshBasicMaterial({visible:false}))
    deskHit.position.set(0,1.06,1.371);deskHit.userData.id=m.id
    g.add(deskHit);moving.push(toy.hit,deskHit)
  })
  const motions=player()
  function pose(s){return motions.pose(s.m,s.state,s.pose,time,reduced.matches)}
  const walk=courier(scene,stations,document.getElementById('speech'))
  const ray=new T.Raycaster()
  const board=document.getElementById('milestone'),sign=document.getElementById('roomSign'),pin=new T.Vector3()
  const paint=painter(renderer,scene)
  let look='grove',view=profile(look),book
  const brush=new T.Vector3()
  function project(obj){
    if(obj.isObject3D)obj.getWorldPosition(brush)
    else brush.copy(obj)
    brush.project(camera)
    return {x:(1+brush.x)*width/2,y:(1-brush.y)*height/2}
  }
  let lightMode=true, focus=null, width,height,h,w,span,portrait,roomState,lastSpan,depth
  let targetX=0,targetY=0,zoom=1,camX=0,camZ=0,camZoom=1,tilt=PI/6,time=0,stageY=5.31
  function day(isDay){
    lightMode=isDay
    if(!view.flat)lighting(view.lighting,warm,key,rim,isDay)
    roomState.decorate(view,!isDay)
    roomState.glass.forEach(m=>m.material.map=roomState.sky[isDay?0:1])
    paint.refresh()
    renderer.shadowMap.needsUpdate=true
  }
  let pendingLayout=false
  // Retheme the last committed seating plan even when a visit has frozen
  // movement for a resize. A paused camera never triggers seat reassignment.
  let fittedPlan
  function fitFixtures(plan){
    const {unit,width,height,grid:seating}=plan
    const labels=stations.map(s=>deskPost(s.m))
    let grid=placement(view,seating,width,height,labels)
    const note=document.getElementById('fitNotice')
    if(grid.issues.length&&view.fixtures){
      const message=diagnostic(grid.issues[0])
      if(note){note.textContent=message+tr('。本视口暂用默认安装位置。','. Using the default layout at this screen size.');note.hidden=false}
      grid=placement({...view,fixtures:undefined},seating,width,height,labels)
    }else if(note)note.hidden=true
    const wallKey=JSON.stringify(grid.board)
    if(!roomState||lastSpan!==span||roomState.depth!==depth||stageY!==roomState.stageY||roomState.wallKey!==wallKey){
      if(roomState){
        world.traverse(o=>{
          if(o.userData.sharedAsset)return
          if(o.material?.vertexColors||o.material?.map)o.geometry?.dispose()
          if(o.material?.map){o.material.map.dispose();o.material.dispose()}
        })
        roomState.sky.forEach(tex=>tex.dispose())
        world.clear()
      }
      roomState=room(world,span,(grid.board.base-stageY)*2,depth,brand,grid.board)
      roomState.wallKey=wallKey
      roomState.board=grid.board
      bake(world,roomState.hands)
      roomState.depth=depth;roomState.stageY=stageY;lastSpan=span;day(lightMode);paint.refresh()
    }
    stations.forEach((station,i)=>{
      const scale=station.g.scale.x
      if(plates[i]){
        const text=deskPost(station.m),post=station.post
        const anchor=station.anchor=grid.posts[i]
        clearSet(post)
        if(!view.flat)mount(post,anchor.custom,'post',anchor.x,anchor.y,anchor.z,anchor.width,anchor.height,text,station.m.chief,anchor.angle)
        plates[i].style.width=Math.round(anchor.width*unit*scale)+'px'
        plates[i].style.height=Math.round(anchor.height*unit*scale)+'px'
        plates[i].style.maxWidth='none'
      }
    })
    renderer.shadowMap.needsUpdate=true
  }
  function resize(){
    if(!canvas.clientWidth||!canvas.clientHeight)return
    width=canvas.clientWidth;height=canvas.clientHeight
    const ratio=width/height
    portrait=ratio<1.07
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8,2350/width))
    renderer.setSize(width,height,false)
    // Keep the current path, contact points and pause position while the viewport changes.
    // Seat the actors in the new grid only once the visit ends.
    if(walk.trip){
      pendingLayout=true
      w=h*ratio
      camera.left=-w/2;camera.right=w/2
      updateCamera(true)
      return
    }
    pendingLayout=false
    const grid=framing(staff.length,width,height)
    ;({w,h,stageY,depth,span}=grid)
    const unit=width/w
    document.body.classList.toggle('dense',unit<43)
    document.body.classList.toggle('tiny',unit<26)
    const maxWidth=Math.min(244,width/(portrait?2:Math.min(4,staff.length))-16,Math.max(174,unit*4.42))
    document.documentElement.style.setProperty('--seat-size',maxWidth+'px')
    stations.forEach((station,i)=>{
      const {x,z,scale,angle,row}=grid.points[i],g=station.g
      g.position.set(x,0,z)
      g.rotation.y=angle
      g.scale.setScalar(scale)
      station.row=row
      station.sideLabel=grid.points[i].sideLabel
      station.bubble.style.setProperty('--caption',(station.sideLabel||0)+'px')
      station.bubble.classList.toggle('single-line',!!grid.points[i].singleLine)
      station.bubble.classList.toggle('narrow-script',!!station.sideLabel&&station.sideLabel<160)
      station.bubble.classList.toggle('brief',!!grid.points[i].short)
      station.bubble.classList.toggle('slim',!!station.sideLabel&&station.sideLabel<114)
      station.bubble.style.setProperty('--seat-size',Math.round(maxWidth)+'px')
    })
    fittedPlan={grid,unit,width,height}
    fitFixtures(fittedPlan)
    Object.assign(camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2})
    camZ=(h/2-stageY)*2
    updateCamera(true)
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function updateCamera(snap=false,dt=1/40){
    let tx=0,tz=(h/2-stageY)*2,tZoom=zoom
    let angle=PI/6
    if(focus){
      angle=.454
      const f=stations.find(s=>s.m.id===focus)
      tZoom=portrait?Math.min(w/6.56,h/10.4):Math.min(w/10.5,h/5.875)
      tx=f.g.position.x+(portrait?0:Math.min(width*.258,198)/width*w/tZoom)
      tz=f.g.position.z-2.72+(portrait?Math.min(316,height*.404)/height*h/tZoom:0)
    }
    const tracking=walk.target(w,h,portrait,tz)
    if(tracking){
      tx=tracking.x;tz=tracking.z;tZoom=tracking.zoom
    }
    const ease=snap||reduced.matches?1:tracking?1-Math.exp(-dt*8.2):1-Math.exp(-dt*9.2)
    camX+=(tx+targetX-camX)*ease
    camZ+=(tz+targetY-camZ)*ease
    camZoom+=(tZoom-camZoom)*ease
    tilt+=(angle-tilt)*ease
    camera.position.set(camX,Math.sin(tilt)*110,camZ+Math.cos(tilt)*110)
    camera.lookAt(camX,0,camZ)
    camera.zoom=camZoom
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
  }
  function track(){
    pin.copy(roomState.pin).project(camera)
    const bx=Math.round((pin.x+1)*width/2),by=Math.round((1-pin.y)*height/2)
    const wall=roomState.board
    const dx=Math.round(wall.rightX*camZoom)
    const overview=!focus&&!walk.trip
    const show=(el,x,y,w,h)=>{
      const visible=overview&&x-w/2>=0&&x+w/2<=width&&y-h/2>=0&&y+h/2<=height
      el.style.visibility=visible?'visible':'hidden'
      const pos='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)'
      if(el.style.transform!==pos||el.style.width!==w+'px'||el.style.height!==h+'px'){
        el.style.transform=pos
        el.style.width=w+'px'
        el.style.height=h+'px'
        if(el===board){
          el.parentElement.style.setProperty('--board-x',x+'px')
          el.parentElement.style.setProperty('--board-end',Math.round(y+h/2+8)+'px')
        }
      }
    }
    show(board,bx+dx,by+Math.round(wall.panelY*camZoom),Math.round(wall.panel*camZoom),Math.round(wall.panelH*camZoom))
    show(sign,bx+Math.round(wall.signX*camZoom),by+Math.round(wall.signY*camZoom),Math.round(wall.sign*camZoom),Math.round(wall.signH*camZoom))
    stations.forEach(({point,g,m,bubble},i)=>{
      const suppressed=focus&&focus!==m.id
      const plate=plates[i]
      if(plate){
        const anchor=stations[i].anchor
        if(view.flat){
          point.setFromMatrixPosition(g.matrixWorld).project(camera)
          point.x+=anchor.x*g.scale.x*camZoom*2/w
          point.y-=anchor.y*g.scale.x*camZoom*2/h
        }else point.set(anchor.x,anchor.y,anchor.z).applyMatrix4(g.matrixWorld).project(camera)
        const x=Math.round((1+point.x)*width/2),y=Math.round((1-point.y)*height/2)
        const pos='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+camZoom.toFixed(3)+')'
        if(plate.style.transform!==pos)plate.style.transform=pos
        plate.hidden=!!suppressed||x<0||x>width||y<0||y>height
      }
      if(suppressed){bubble.style.visibility='hidden';return}
      point.set(0,2.216,0).applyMatrix4(g.matrixWorld).project(camera)
      const top=(1-point.y)*height/2-(m.animal==='bunny'?1.712:m.animal==='bear'?1.171:1.412)*height/h*g.scale.x*camZoom
      const left=(point.x+1)*width/2
      const side=!!stations[i].sideLabel&&!focus&&camZoom<1.16
      bubble.classList.toggle('beside',side)
      const visible=top>=0&&left>0&&left<width&&top<=height&&(!focus||top>130)
      bubble.style.visibility=visible?'visible':'hidden'
      if(visible){
        const pad=portrait?Math.min(92,width*.24):Math.min(128,Math.max(94,width/w*2.24))
        const x=Math.max(pad,Math.min(width-pad,left))
        const transform=side?
          'translate3d('+Math.round(left+2.08*height/h+12)+'px,'+Math.round((1-point.y)*height/2+.88*height/h)+'px,0) translateY(-50%)':
          'translate3d('+Math.round(x)+'px,'+Math.round(top)+'px,0) translate(-50%,-100%)'
        if(bubble.style.transform!==transform)bubble.style.transform=transform
      }
    })
  }
  let progress={stage:tr('读取中','Loading')},last=-1,shadow=-1,ready=false,loaded=false
  window.addEventListener('studio-art',()=>{loaded=true;renderer.shadowMap.needsUpdate=true})
  function frame(at){
    requestAnimationFrame(frame)
    if(document.hidden||at-last<1000/40)return
    const dt=Math.max(0,Math.min(.1,(at-last)*.001));last=at
    if(!reduced.matches&&!walk.trip?.paused)time+=dt
    walk.advance(dt)
    if(!walk.trip?.paused||loaded)for(const s of stations)s.displayPose=pose(s)
    if(!view.flat){drift(roomState.set,time);updateSky(time)}
    if(!walk.trip?.paused)updateCamera(false,dt)
    if(!view.flat&&(!walk.trip?.paused||loaded))for(const s of stations){
      s.toy.animate(time,s.state,s.m.id===focus,reduced.matches,s.displayPose)
    }
    loaded=false
    const v=walk.trip
    if(v){
      document.getElementById('progress').style.transform='scaleX('+v.ratio+')'
      const phase=document.getElementById('phase')
      if(phase.textContent!==v.phase)phase.textContent=v.phase
      walk.align(camera,width,height)
    }
    steam.forEach((m,j)=>{
      const k=(time*.63+j*.517)%1
      m.position.set(.063*Math.sin(k*6+j),.33+.39*k,0)
      m.visible=Math.abs(m.parent.rotation.x)<.042
      m.material.opacity=.61*Math.sin(PI*k)
    })
    const angles=clockAngles(new Date())
    roomState.hands.forEach((hand,i)=>hand.rotation.z=-angles[i])
    if(time-shadow>.13||(walk.trip&&!walk.trip.paused)){renderer.shadowMap.needsUpdate=true;shadow=time}
    const info={...progress,hot:board.matches(':hover,:focus-visible'),open:board.getAttribute('aria-expanded')==='true'}
    if(view.flat){
      book.office(stations,time,!lightMode,v,project,height/h*camZoom,project(roomState.pin),roomState.board,camZoom,brand,info)
    }else{
      roomState.readout?.update(info)
      paint.draw(camera)
    }
    track()
    if(!ready){document.body.classList.add('ready');ready=true}
  }
  function pickAt(x,y){
    if(view.flat)return book.pick(x,y)
    ray.setFromCamera(new T.Vector2(x/width*2-1,1-y/height*2),camera)
    return ray.intersectObjects(moving,false)[0]?.object.userData.id
  }
  let drag
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||walk.trip)return
    drag=[e.clientX,e.clientY,targetX,targetY]
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    if(!drag){canvas.style.cursor=pickAt(e.clientX,e.clientY)?'pointer':zoom>1?'grab':'default';return}
    if(zoom<=1||focus)return
    const limit=1-1/zoom
    targetX=T.MathUtils.clamp(drag[2]+(drag[0]-e.clientX)*w/width/zoom,-w*limit/2,w*limit/2)
    targetY=T.MathUtils.clamp(drag[3]+(drag[1]-e.clientY)*h/height/zoom*2,-h*limit,h*limit)
  })
  canvas.addEventListener('pointerup',e=>{
    if(drag&&Math.hypot(drag[0]-e.clientX,drag[1]-e.clientY)<6)choose(pickAt(e.clientX,e.clientY)||null)
    drag=null
  })
  canvas.addEventListener('pointercancel',()=>drag=null)
  canvas.addEventListener('wheel',e=>{
    if(focus||e.ctrlKey||walk.trip||board.getAttribute('aria-expanded')==='true')return
    e.preventDefault()
    zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.0012),1,3)
    if(zoom===1){targetX=targetY=0}
  },{passive:false})
  resize()
  let resizeFrame
  window.addEventListener('resize',()=>{
    clearTimeout(resizeFrame)
    resizeFrame=setTimeout(resize,110)
  })
  requestAnimationFrame(frame)
  return {
    progress(value){progress=value},
    style(id){
      if(!validLook(id)||look===id&&view===profile(id))return
      look=id;view=profile(id)
      document.body.dataset.look=view.room
      if(view.flat)book??=storybook(canvas)
      book?.visible(view.flat,view.room,view)
      canvas.setAttribute('aria-label',looks[id][0]+tr('办公室，点选任意人物查看任务',' office. Select anyone to see their task.'))
      // The four illustrators share one set of contact points and walk timing.
      const rig=view.rig
      stations.forEach(({m,toy,furniture})=>{
        const model=view.flat?m:costume(m,view)
        toy.dress(rig,model);furniture.dress(rig,model)
      })
      walk.refit()
      for(const s of stations){
        if(!walk.trip?.paused)s.displayPose=pose(s)
        else s.displayPose={...s.pose,motion:s.displayPose?.motion}
        s.toy.animate(time,s.state,s.m.id===focus,reduced.matches,s.displayPose)
      }
      if(fittedPlan)fitFixtures(fittedPlan)
      else resize()
      day(lightMode)
      paint.set(view.room)
    },
    deliver(e,done,speed=1){
      focus=null;zoom=1;targetX=targetY=0
      walk.start(e,portrait,done,reduced.matches,speed)
    },
    stop(){walk.clear();if(pendingLayout)resize()},
    pause(){if(walk.trip)walk.trip.paused=!walk.trip.paused;return walk.trip?.paused},
    select(id){
      focus=id;zoom=1;targetX=targetY=0
      if(id&&view.flat&&!reduced.matches)book?.wave(id,time)
      if(id)stations.find(s=>s.m.id===id)?.toy.wave(time)
    },
    act(id,clip){
      if(walk.trip||reduced.matches)return
      motions.play(id,clip,time)
    },
    state(id,state,mark=''){
      const station=stations.find(s=>s.m.id===id)
      station.state=state
      station.mark=mark
      station.furniture.mark(mark)
    },
    day
  }
}
