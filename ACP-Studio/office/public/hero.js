/* The cover is an illustration. It never reads telemetry or generates events. */
import {setDesign,clearSet,lighting} from './spaces.js'
import {T,group,box,ball,books,label,plant,cyl,bake,PI,shade,painter,exterior,picture} from './art.js'
import {character,roster} from './models.js'
import {desk} from './scene.js'
import {clockAngles,cover,coverFrame,coverSeats,readLook,validLook,profile} from './layout.js'

import {storybook,folioPreview} from './paper.js'
import {outside} from './weather.js'
import {updateSky} from './landscape.js'
import {scenery} from './skin-model.js'
import {player} from './motion.js'
import {costume} from './skin.js'
import {environment,drift} from './atmosphere.js'
function architecture(room,lead,view){
  const {width,depth,wall,base}=cover
  const edge=0x769982, ice=0xe1eae2, white=0xf9faf5, ink=0x47594d, oak=0xc1b097
  box(room,edge,0,-(base+.06)/2,0,width,base-.06,depth,.23,4)
  box(room,0xe8d9c6,0,-.105,0,width-.14,.22,depth-.15,.1)
  for(let i=1;i<11;i++)box(room,0xd7c6b5,0,.008,depth*(i/11-.5),width-.38,.009,.016)
  const left=group(room,-width/2+.28,0,0)
  left.rotation.y=PI/2
  const back=group(room,0,0,-depth/2+.31)
  for(const [g,w] of [[left,depth-.2],[back,width-.19]]){
    box(g,ice,0,wall/2-.03,0,w,wall,.38,.104)
    box(g,edge,0,wall,0,w+.03,.14,.408,.063)
    box(g,white,0,.199,.209,w-.23,.3,.14,.041)
    for(const side of [-1,1])box(g,edge,side*(w/2-.085),wall/2,0,.17,wall-.05,.409,.056)
  }
  function window(g,x,width,panes){
    const p=group(g,x,wall-2.27,.23)
    p.scale.y=.863
    box(p,edge,0,0,0,width+.25,3.24,.16,.065)
    box(p,white,0,0,.08,width+.105,3.1,.14,.045)
    const pane=width/panes
    const sky=picture(p,exterior('grove',0,outside()?.day===false,view),0,0,.176,width,2.88,false,true)
    for(let i=1;i<panes;i++)box(p,white,i*pane-width/2,0,.218,.104,2.95,.106,.012)
    box(p,white,0,.72,.219,width,.087,.094,.012)
    box(p,white,0,-1.55,.225,width+.54,.154,.51,.06)
    return sky
  }
  window(back,-2.36,7.69,3)
  const clock=group(back,5,3.42,.316)
  function disk(c,r,z){cyl(clock,c,0,0,z,r,.112,r,56).rotation.x=PI/2}
  disk(ink,.81,0);disk(white,.718,.087)
  for(let i=0;i<12;i++)ball(clock,edge,.612*Math.sin(i*PI/6),.612*Math.cos(i*PI/6),.156,.034)
  const hands=[.324,.489].map((r,i)=>{
    const hand=group(clock,0,0,.175+i*.025)
    box(hand,ink,0,r/2,0,.074,r,.055,.026)
    return hand
  })
  ball(clock,0xb26b50,0,0,.21,.08)
  const cab=group(back,5,0,.872)
  box(cab,oak,0,.747,0,3.9,1.43,1.14,.064)
  for(const x of [-1.25,0,1.25]){
    box(cab,white,x,.752,.557,1.206,1.287,.099,.035)
    box(cab,ink,x,1.03,.643,.418,.075,.08,.034)
  }
  books(cab,-1.12,1.463,.013,1.19,3)
  plant(cab,1.16,1.46,0,.94,0xc0866b)
  label(left,0,3.05,.205,2.74,.914,'ACP','#657d69')
  const dais=group(room,lead.x,0,lead.z+.94*lead.scale)
  dais.scale.set(lead.scale/1.1,1,lead.scale/1.1)
  box(dais,edge,0,.15,0,6.21,.31,4.81,.11)
  box(dais,0xebeee5,0,.35,0,6.28,.13,4.88,.063)
  bake(room,hands)
  return hands
}
function mount(canvas){
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
  gl.shadowMap.enabled=true
  gl.shadowMap.type=T.PCFSoftShadowMap
  gl.shadowMap.autoUpdate=false
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-8,8,7,-7,.2,90)
  const sun=new T.DirectionalLight(0xfffcf8,1.92), rim=new T.DirectionalLight(0xf4faff,1.17)
  sun.position.set(4,13,8)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-11,right:11,top:11,bottom:-11,near:.5,far:40})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1536,1536)
  sun.shadow.bias=-.00037;sun.shadow.normalBias=.022
  rim.position.set(-4,5,-8)
  const ambient=new T.HemisphereLight(0xffffff,0xf2f4f3,1.92)
  scene.add(ambient,sun,rim)
  const world=group(scene)
  const motions=player()
  let book,castList=[]
  const paint=painter(gl,scene)
  const example={lead:'boss',agents:[
    {id:'boss',zone:'LEAD',avatar:'bear'},
    {id:'design',zone:'DESIGN',avatar:'cat'},
    {id:'build',zone:'BUILD',avatar:'horse'}]}
  let set,lead,desks=[],illustration=true,toys=[],mode=readLook(),view=profile(mode),signature=''
  function populate(config){
    const staff=roster(config)
    const identity=JSON.stringify(staff.map(m=>[m.id,m.animal,m.zone,m.role,m.shirt,m.chief]))
    if(identity===signature)return
    signature=identity
    illustration=config===example
    castList=staff
    toys.forEach(t=>t.dispose())
    world.traverse(o=>{if(o.userData.id){o.geometry.dispose();o.material.dispose()}})
    clearSet(world)
    const seats=coverSeats(staff.length)
    lead=seats[0];set=group(world);desks=[]
    toys=staff.map((m,i)=>{
      const {x,y,z,angle,scale}=seats[i]
      const station=group(world,x,y,z)
      station.rotation.y=angle
      station.scale.setScalar(scale)
      const furniture=desk(group(station),m,i,[])
      desks.push(furniture)
      const {mug}=furniture
      return character(station,m,i,mug)
    })
    style(mode)
  }
  let coverHands=[]
  function style(id,recipe=profile(id)){
    if(!validLook(id))return
    mode=id;view=recipe
    const night=outside()?.day===false
    if(view.flat)book??=storybook(canvas,true)
    book?.visible(view.flat,view.room,view)
    clearSet(set)
    coverHands=[]
    if(!view.flat){
      if(view.room==='grove'){
        coverHands=architecture(set,lead,view)
        environment(set,view.props,lead,0,night)
      }else setDesign(set,view.room,{lead,night,view})
      scenery(set,view.model)
      lighting(view.lighting,ambient,sun,rim,!night,true)
      toys.forEach((toy,i)=>{
        const m=costume(castList[i],view)
        toy.dress(view.rig,m);desks[i].dress(view.rig,m)
      })
    }
    paint.set(view.room)
    fit();dirty=true;request()
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let target=0,frame=0,last=-1000,dirty=true,shadowTime=-1000
  function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    gl.setPixelRatio(Math.min(2,window.devicePixelRatio))
    gl.setSize(w,h,false)
    const [pitch,yaw]=({studio:[.352,.364],ink:[.247,.084],pixel:[.498,.067],anime:[.349,.233],orbit:[.441,.41],toy:[.483,.279],meadow:[.412,.369]})[view.room]||[cover.pitch,cover.yaw]
    const {top,right,center}=coverFrame(w/h,pitch,yaw)
    Object.assign(camera,{left:-right,right,top,bottom:-top})
    camera.position.setFromSphericalCoords(26,PI/2-pitch,yaw)
    camera.position.y+=center
    camera.lookAt(0,center,0)
    camera.updateProjectionMatrix()
    dirty=true;request()
  }
  function draw(t){
    frame=0
    if(document.hidden||!document.body.hasAttribute('data-home'))return
    if(!reduce.matches)request()
    if(!dirty&&t-last<1000/32)return
    const dt=Math.min(100,t-last)
    last=t
    if(view.flat){
      book.cover(castList,reduce.matches?0:t/1000,illustration,reduce.matches?null:motions)
      dirty=false
      return
    }
    if(coverHands.length){
      const angles=clockAngles(new Date())
      coverHands.forEach((hand,i)=>hand.rotation.z=-angles[i])
    }
    updateSky(reduce.matches?0:t/1000)
    if(reduce.matches)target=world.rotation.y=0
    world.rotation.y+=(target-world.rotation.y)*(1-Math.exp(-dt*.005))
    toys.forEach((toy,i)=>{
      const state=illustration?(i===0?'idle':'running'):'unknown'
      toy.animate(t/1000,state,false,reduce.matches,motions.pose(castList[i],state,{},t/1000,reduce.matches))
    })
    drift(set,reduce.matches?0:t/1000)
    gl.shadowMap.needsUpdate=dirty||Math.abs(target-world.rotation.y)>.0002||t-shadowTime>125
    if(gl.shadowMap.needsUpdate)shadowTime=t
    paint.draw(camera)
    dirty=false
  }
  function request(){if(!frame)frame=requestAnimationFrame(draw)}
  canvas.onpointermove=e=>{
    if(!reduce.matches&&e.pointerType==='mouse')target=T.MathUtils.clamp(2*e.offsetX/canvas.clientWidth-1,-1,1)*cover.swing
  }
  canvas.onpointerleave=()=>target=0
  populate(example)
  setInterval(()=>{
    if(reduce.matches&&coverHands.length&&!document.hidden&&document.body.hasAttribute('data-home')){
      dirty=true;request()
    }
  },30000)
  window.addEventListener('studio-art',()=>{dirty=true;request()})
  new ResizeObserver(fit).observe(canvas)
  reduce.addEventListener('change',fit)
  document.addEventListener('visibilitychange',fit)
  fit()
  window.addEventListener('studio-weather',()=>style(mode,view))
  window.addEventListener('cover-look',e=>style(e.detail))
  window.addEventListener('cover-roster',e=>{
    if(e.detail?.agents?.length>=1&&e.detail.agents.length<=15)populate(e.detail)
  })
  window.dispatchEvent(new Event('cover-ready'))
}
try{mount(document.querySelector('#model'))}catch{
  document.querySelector('#cover').classList.add('flat')
}
// The picker is rendered from the actual rigs. One small offscreen context is
// shared by all tiles. No animation loop survives a closed picker.
function casting(){
  const gl=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
  gl.setSize(312,264)
  const stage=new T.Scene(),camera=new T.OrthographicCamera(-2.43,2.43,3.875,-.237,.1,30)
  camera.position.set(0,1.417,12)
  camera.lookAt(0,0,0)
  const sky=new T.HemisphereLight(),sun=new T.DirectionalLight(),rim=new T.DirectionalLight()
  stage.add(sky,sun,rim)
  const paint=painter(gl,stage),cast=new Map()
  const sample=roster({lead:'director',agents:[{id:'director',avatar:'bear'}]})
  function actors(style){
    const root=new T.Group()
    const list=([sample[0]]).map((m,i)=>{
      const stand=group(root)
      shade(stand,0,0,.04,2.899,1.861,.51)
      const toy=character(stand,m,i,new T.Group())
      toy.dress(style)
      return toy
    })
    return {root,list}
  }
  let active,loop=0
  window.addEventListener('studio-art',()=>{
    const modal=document.getElementById('dialog')
    if(modal.open)for(const btn of modal.querySelectorAll('button[data-look]'))if(cast.has(profile(btn.dataset.look).cast))draw(btn)
  })
  function draw(button,t=0){
    const view=profile(button.dataset.look),style=view.cast
    if(view.flat){folioPreview(style,button.querySelector('canvas').getContext('2d'),t,view);return}
    if(!cast.has(style))cast.set(style,actors(style))
    const {root,list}=cast.get(style)
    if(active!==root){
      active?.removeFromParent()
      stage.add(root);active=root
      paint.set(style)
    }
    lighting(view.lighting,sky,sun,rim)
    list.forEach((model,i)=>{
      model.dress(style,costume(sample[i],view))
      const pace=t?Math.sin(t*2.7)**2*.762:0,step=t*6.98
      model.root.rotation.y=(i?-1:1)*(.235+.369*Math.sin(t*2.37))
      model.animate(t,'unknown',false,false,{visit:true,stand:1,lift:.117,step,pace,stride:pace*Math.sin(step)})
    })
    paint.draw(camera)
    const ctx=button.querySelector('canvas').getContext('2d')
    ctx.clearRect(0,0,312,264)
    ctx.drawImage(gl.domElement,0,0)
  }
  return ()=>{
    const modal=document.getElementById('dialog')
    const buttons=[...modal.querySelectorAll('button[data-look]')]
    const reduce=matchMedia('(prefers-reduced-motion: reduce)')
    cancelAnimationFrame(loop)
    let index=0,hover,last=-1000,start=0
    function frame(t){
      if(!modal.open||!buttons[0]?.isConnected)return
      if(index<buttons.length)draw(buttons[index++])
      else if(hover&&t-last>=1000/25){
        last=t;draw(hover,(t-start)*.001)
      }
      if(index<buttons.length||hover)loop=requestAnimationFrame(frame)
    }
    function activate(btn){
      if(reduce.matches)return
      if(hover&&hover!==btn)draw(hover)
      hover=btn;start=performance.now()
      cancelAnimationFrame(loop);loop=requestAnimationFrame(frame)
    }
    buttons.forEach(b=>{
      b.onpointerenter=b.onfocus=()=>activate(b)
      b.onpointerleave=b.onblur=()=>{if(b===hover)activate(null)}
    })
    loop=requestAnimationFrame(frame)
  }
}
let showModels
window.addEventListener('show-cast',()=>{showModels??=casting();showModels()})
