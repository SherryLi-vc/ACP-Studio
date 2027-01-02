import {drawMark} from './marks.js'
import {T,texture,PI,tau,group,box,ball,cyl,tube,ring,bake,shade,label,plant,leaf,books,picture,exterior} from './art.js'
import {forms,kindFor} from './rigs.js'
import {panel} from './human.js'

import {environment} from './atmosphere.js'

const pearl=0xf5f3ea,carbon=0x232831,brass=0xc7995f,teal=0x6cebe3,steel=0x88929c
const walnut=0x805941,bark=0x684032,rust=0xc34d39,amber=0xf6b132,navy=0x23243f
const sides=[-1,1]
export function clearSet(root){
  root.traverse(o=>{
    if(o.userData.sharedAsset)return
    if(o.userData.assembled||o.userData.pane)o.geometry.dispose()
    if(o.material?.map){
      if(o.material.map.image?.width!==128)o.material.map.dispose()
      o.material.dispose()
    }
  })
  root.clear()
  delete root.userData.currents
}
function rod(g,c,from,to,r,segments=10){
  const a=new T.Vector3(...from),b=new T.Vector3(...to)
  const center=a.clone().lerp(b,.5),dir=b.sub(a)
  const o=cyl(g,c,...center.toArray(),r,dir.length(),r,segments)
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize())
  return o
}
function lamp(g,x,y,z,c){
  cyl(g,brass,x,y+.326,z,.028,.631)
  cyl(g,c,x,y+.663,z,.146,.287,.267,12)
  ball(g,0xffecab,x,y+.528,z,.133)
}
function wheels(g,c,h){
  cyl(g,carbon,0,h*.53,0,.087,h*.907)
  for(let n=0;n<5;n++){
    const foot=group(g);foot.rotation.y=n*tau/5
    rod(foot,c,[0,.274,0],[0,.134,.584],.043)
    cyl(foot,carbon,0,.082,.57,.083,.09).rotation.z=PI/2
  }
}
// The decal stays attached to the display during camera moves and handoffs.
// Repaint the same texture when a worker switches models.
export function monitorMark(parent,y,z,light=false,tilt=0){
  const tex=texture(192,192,()=>{})
  const decal=picture(parent,tex,0,y,z,.54,.56,false,true)
  decal.rotation.x=tilt
  const c=tex.image.getContext('2d')
  function paint(key){
    c.clearRect(0,0,192,192)
    drawMark(c,key,96,96,key?182:100,light?'#253e49':'#fffdf3')
    tex.needsUpdate=true
  }
  paint('')
  return paint
}
function display(g,style,x,y,c,accent){
  const p=group(g,x,y,1.773)
  p.rotation.y=.333*Math.sign(x)
  const glow=style==='orbit',chunk=style==='pixel',round=style==='toy'
  const h=style==='studio'?.859:round?.675:.644
  const w=style==='studio'?1.347:style==='ink'?.944:1.144
  if(chunk){
    box(p,0x683728,0,.073,0,1.234,.146,.801)
    box(p,0xe9c18d,0,h,0,w,1.036,.688)
    for(let n=-2;n<=2;n++)box(p,bark,n*.133,h,.35,.055,.473,.04)
  }else if(round){
    cyl(p,accent,0,.176,0,.291,.318,.371)
    box(p,pearl,0,h,0,w,.867,.467,.186,4)
    for(const s of sides)ball(p,c,s*.54,h+.28,0,.133)
  }else if(glow){
    cyl(p,carbon,0,.051,0,.313,.089,.383,8)
    cyl(p,accent,0,.106,0,.237,.045)
    for(let j=0;j<3;j++)box(p,j===1?0x245c73:0x306f80,0,h-.306+j*.32,0,w-.067*j,.302,.04)
    for(const s of sides)box(p,teal,s*.579,h,0,.034,.991,.048)
    for(let n=0;n<5;n++)box(p,teal,-.144,h+.366-n*.075,.023,.613-.061*n,.016,.014)
  }else if(style==='anime'){
    box(p,navy,0,.037,-.283,w,.071,.816,.017)
    box(p,navy,0,.482,.084,w,.88,.069,.029).rotation.x=.183
  }else{
    const thin=style==='studio',arch=style==='ink'
    box(p,c,0,.031,0,.618,.061,.363,.017)
    if(thin){
      rod(p,c,[-.22,.05,0],[-.22,.452,.22],.042)
      rod(p,c,[-.22,.452,.22],[-.18,h-.244,.074],.042)
      box(p,c,0,h,0,w,.813,.063,.018)
      box(p,steel,0,h,.034,w-.053,.754,.019,.007)
    }else{
      cyl(p,accent,0,.226,0,.078,.462,.124,8)
      box(p,c,0,h,0,w,.826,.149,.069)
      for(const s of sides)box(p,accent,s*w*.426,h,.079,.021,.73,.028)
      if(arch)ring(p,accent,0,h+.199,0,.427,.033)
    }
  }
  const screen=group(p,0,style==='anime'?.482:h,chunk?-.351:round?-.244:glow?-.031:style==='studio'?-.035:style==='anime'?.046:-.078)
  if(style==='anime')screen.rotation.x=.183
  box(screen,0x203848,0,0,0,w-.072,.739,.018,chunk?0:.007)
  for(let i=0;i<5;i++)box(screen,i%2?pearl:accent,.038*i,.208-i*.097,-.012,w*.629-.063*i,.023,.012)
  if(style==='anime')return monitorMark(p,.482,.125,false,.183)
  if(style==='studio')return monitorMark(p,h+.074,.06,true)
  return monitorMark(p,h,round?.24:.09,round)
}
export function furniture(g,chair,m,i,style){
  const kind=kindFor(style,i)
  const r=forms[kind]||{sit:.852,desk:1.053}
  const y=r.desk,u=r.sit-(kind==='studio'?.184:.14)
  const w=m.chief?4.36:3.72,d=w/2-.224,sign=m.pcSide
  const palette={studio:[carbon,steel],pixel:[bark,amber],ink:[0x495762,0xd38a68],anime:[navy,0xef353a],
    meadow:[0x343046,0xe7ad56],orbit:[0x35445a,teal],toy:[0x277582,0xffb62f]}
  const [c,a]=palette[style]
  shade(g,0,.027,1.243,w*1.39,3.44,.386)
  shade(g,0,.029,-.11,2.661,2.262,.381)
  if(style==='studio'){
    // Walnut veneer, mitred steel sleds, suspended drawer and mesh task chair.
    for(let j=0;j<8;j++)box(g,[0xa57654,0x996949,0xa37354,0x976745][j%4],0,y-.048,.571+j*.21,w,.096,.21,.007)
    for(const s of sides){
      const x=s*d
      for(const z of [.651,2.002])box(g,c,x,y*.485,z,.077,y*.917,.087,.012)
      box(g,c,x,.052,1.324,.079,.084,1.424,.012)
      box(chair,c,s*.527,u+.15,-.033,.054,.343,.056,.019)
      box(chair,c,s*.527,u+.322,-.061,.088,.056,.511,.026)
      rod(chair,c,[s*.431,u,-.41],[s*.445,u+.907,-.55],.036)
    }
    box(g,c,0,y-.152,1.972,w-.256,.108,.067)
    for(let j=0;j<3;j++){
      box(g,walnut,-sign*(d-.366),y-.318-j*.325,1.517,.709,.318,.999,.013)
      box(g,carbon,-sign*(d-.366),y-.235-j*.325,2.024,.186,.024,.014)
    }
    box(g,0x484c48,0,y+.006,1.236,1.681,.012,1.104,.005)
    box(chair,c,0,u-.061,0,1.051,.15,.911,.071)
    const back=group(chair,0,u,-.448);back.rotation.x=-.163
    for(let j=0;j<16;j++)box(back,0x424a51,0,.142+.053*j,0,.902,.047,.061,.017)
    if(m.chief)box(back,c,0,1.077,0,.657,.283,.149,.072)
    wheels(chair,a,u)
    books(g,-sign*1.343,y,1.763,.712,2)
  }else if(style==='pixel'){
    for(let j=0;j<4;j++)box(g,j%2?0xc58348:0xe49957,0,y-.094,.704+j*.414,w,.188,.412)
    for(const s of sides){
      for(const z of [.699,1.952]){
        box(g,c,s*d,y/2,z,.325,y,.324)
        box(g,amber,s*d,.152,z,.412,.178,.401)
        box(chair,c,s*.419,u/2,z===.699?.304:-.354,.164,u,.173)
      }
      box(g,c,s*(d-.313),y*.641,1.973,.363,.259,.211)
    }
    box(chair,0xb5563c,0,u-.072,0,1.174,.17,1.046)
    for(let j=-2;j<=2;j++)box(chair,c,j*.211,u+.261,-.469,.184,.729,.131)
    for(let j=0;j<3;j++)box(g,amber,-sign*1.33,y+.056+.106*j,1.822,.348,.099,.324)
  }else if(style==='meadow'){
    const cherry=0x783e2b,velvet=m.chief?0x742f44:0x32555a
    box(g,cherry,0,y-.107,1.313,w,.213,1.796,.054)
    box(g,a,0,y-.133,1.313,w+.01,.034,1.808,.016)
    box(g,velvet,0,y,1.291,w-.281,.023,1.481,.011)
    box(g,cherry,0,y-.361,2.009,w-.365,.347,.133,.018)
    for(const s of sides){
      for(const z of [.688,1.975]){
        cyl(g,cherry,s*d,y*.47,z,.136,y*.94,.098,8)
        for(const h of [.104,y-.287])cyl(g,a,s*d,h,z,.158,.128,.144,8)
        cyl(g,walnut,s*d,.071,z,.156,.142,.201,8)
      }
      box(chair,cherry,s*.492,u-.136,-.034,.139,u+.496,.794,.044)
      cyl(chair,cherry,s*.526,u+.657,-.434,.069,1.551)
      ball(chair,a,s*.526,u+1.473,-.434,.104)
    }
    box(chair,velvet,0,u-.071,0,1.123,.154,.957,.033)
    box(chair,velvet,0,u+.569,-.441,1.021,1.469,.19,.075)
    box(chair,a,0,u+1.255,-.343,.572,.572,.058).rotation.z=PI/4
    // Brass-bound journals, a corked vial and a quill holder.
    const x=-sign*1.369
    for(let j=0;j<2;j++){
      const bk=group(g,x,y+.064+j*.107,1.744)
      bk.rotation.y=.166-j*.333
      box(bk,j?0x46325a:0x7e2f33,0,0,0,.619,.106,.427,.023)
      box(bk,0xf7d990,0,0,.211,.566,.051,.014)
    }
    cyl(g,a,x,y+.263,1.741,.153,.076)
    ball(g,0x36a69a,x,y+.402,1.741,.146,.164,.148)
    cyl(g,0x7ac7b5,x,y+.561,1.741,.058,.111)
    cyl(g,cherry,x,y+.645,1.741,.063,.073)
    cyl(g,0x443956,x,y+.113,.837,.121,.213,.15)
    rod(g,a,[x,y+.18,.837],[x-sign*.291,y+.723,.777],.018)
    ball(g,0xf2e2bf,x-sign*.233,y+.638,.778,.082,.257,.029).rotation.z=sign*.459
  }else if(style==='ink'){
    box(g,c,0,y-.038,1.281,w,.076,1.592,.028)
    for(const s of sides){
      cyl(g,c,s*d,y*.446,1.312,.103,y*.889,.216,8)
      cyl(g,c,s*d,.113,1.312,.267,.214,.446,8)
      tube(g,c,[[s*d,.46,1.31],[s*(d-.312),.824,1.31],[s*.283,y-.084,1.31]],.056)
      for(const t of sides)tube(chair,c,[[s*.432,0,t*.314],[s*.273,.39,t*.274],[s*.432,u,t*.312]],.052)
      tube(chair,c,[[s*.497,u,-.379],[s*.451,u+.87,-.469],[0,u+1.384,-.514]],.059)
      for(let j=0;j<3;j++)cyl(g,0xeeead4,-sign*(1.194+j*.168),y+.164+.049*j,1.77+s*.111,.043,.327+j*.098)
    }
    box(chair,0x424361,0,u-.062,0,.998,.132,.868,.064)
  }else if(style==='anime'){
    box(g,pearl,0,y-.05,1.302,w,.102,1.678,.018)
    for(const s of sides){
      rod(g,c,[s*(d-.327),.056,.699],[s*d,y-.066,2.016],.069,4)
      rod(g,a,[s*d,.061,1.993],[s*(d-.186),y-.066,.613],.057,4)
      box(g,c,s*(d-.149),.055,1.317,.098,.109,1.485)
    }
    box(chair,a,0,u-.076,0,1.086,.153,.86,.052)
    box(chair,c,0,u+.338,-.39,.947,.82,.137,.064).rotation.x=-.173
    box(chair,a,-.179,u+.447,-.414,.127,.589,.104).rotation.z=.196
    wheels(chair,c,u)
    for(let j=0;j<3;j++)box(g,j===2?a:navy,-sign*1.29,y+.039+j*.073,1.752,.646,.069,.451).rotation.y=.234*j
  }else if(style==='toy'){
    const band=m.chief?0xb94332:c
    box(g,band,0,y-.184,1.314,w,.317,1.731,.034)
    box(g,pearl,0,y-.054,1.314,w+.047,.108,1.779,.018)
    for(const s of sides){
      for(let j=0;j<3;j++)box(g,[c,a,band][j],s*(d-.099),.131+j*.26,1.314,.584,.254,1.158,.019)
      for(let j=0;j<2;j++)cyl(g,pearl,s*1.46,y+.041,.752+j*.331,.112,.082)
    }
    for(let j=-4;j<=4;j++)cyl(g,band,j*.368,y-.218,2.21,.097,.067).rotation.x=PI/2
    box(chair,c,0,u/2,0,.96,u,.737,.028)
    box(chair,rust,0,u-.082,0,1.324,.221,1.011,.021)
    box(chair,c,0,u+.434,-.442,1.292,1.04,.166,.043)
    for(let j=-1;j<=1;j++)cyl(chair,c,j*.399,u+.986,-.442,.111,.104)
  }else if(style==='orbit'){
    box(g,carbon,0,y-.105,1.27,w,.212,1.57,.065)
    box(g,a,0,y-.128,2.052,w-.116,.031,.029)
    for(const s of sides){
      const x=s*(d-.081)
      cyl(g,c,x,.113,1.356,.318,.217,.482,6)
      rod(g,steel,[x,.197,1.32],[s*(d-.47),y-.088,1.356],.166,6)
      box(g,pearl,x,y-.256,1.341,.412,.37,1.678,.071)
      box(g,a,x,y-.256,2.184,.268,.049,.012)
      box(chair,pearl,s*.482,u+.277,-.36,.184,.864,.264,.052).rotation.x=-.181
    }
    cyl(chair,c,0,.124,0,.467,.244,.612,8)
    cyl(chair,a,0,.247,0,.448,.031)
    cyl(chair,steel,0,u*.5,0,.155,u)
    box(chair,c,0,u-.092,0,1.065,.186,.874,.07)
    box(chair,c,0,u+.32,-.393,.884,.813,.171,.073)
  }
  const mark=display(g,style,sign*1.137,y,c,a)
  const keys=group(g,0,y,.924)
  box(keys,c,0,.024,0,1.11,.048,.388,style==='pixel'?0:.014)
  const n=style==='studio'?13:style==='pixel'?7:9
  for(let j=0;j<n;j++)for(let k=-1;k<=1;k++)box(keys,style==='orbit'?teal:pearl,((j+.5)/n-.5)*1.052,.061,k*.111,.859/n,.028,.086)
  if(style!=='orbit')ball(g,c,-sign*.693,y+.048,.858,.082,.047,.137)
  if(m.zone){
    const name=style==='toy'?group(g,0,y-.419,2.314):group(g,0,y-.328,style==='studio'?2.069:2.139)
    if(style==='anime')name.rotation.z=.055
    box(name,style==='studio'?walnut:c,0,0,0,style==='studio'?1.31:1.588,.329,.063,style==='toy'?.031:0)
    label(name,0,0,.034,1.168,.269,m.zone,style==='orbit'?'#82fafa':'#fff8e3',144)
  }
  bake(g);bake(chair)
  return mark
}
// Each set has its own silhouette. A live wall uses two bays and leaves the
// centre clear for the working clock and printer. No new aisle obstacles.
const finishes={
  studio:[0xcccac4,0x615955],pixel:[0xe3ac71,0x834629],ink:[0xf7f0e3,0xc1ced0],
  meadow:[0xdac4a5,0x836452],anime:[0xe1dbe0,0x322f46],toy:[0xe4d6b9,0xcb7658],
  orbit:[0x566a7d,0x192736]
}
function facade(g,style,w,side,sky){
  const [floor,c]=finishes[style]
  function pane(x,y,width,height,z=.01){
    const pane=picture(g,sky,x,y,z,width,height,false,true)
    pane.material.transparent=false;pane.material.depthWrite=true
    pane.castShadow=false
    return pane
  }
  if(style==='studio'){
    if(side){
      box(g,0x745542,0,2.5,0,w,5,.199)
      for(let j=0;j<38;j++)box(g,[0xa37958,0x986747,0x956748][j%3],(j+.5)*w/38-w/2,2.501,.114,w/48,5,.115)
      box(g,carbon,0,2.589,.194,3.63,1.464,.09,.014)
      label(g,0,2.589,.244,2.385,.817,'ACP','#f5ece4')
    }else{
      pane(0,2.534,w,4.919)
      for(let j=0;j<=6;j++)box(g,carbon,w*(j/6-.5),2.5,.085,.084,5,.166)
      for(const y of [.09,4.34,4.99])box(g,carbon,0,y,.061,w,.11,.167)
      // Suspended linear pendant, attached to two cantilever standoffs.
      for(const x of [-2.14,2.14]){
        rod(g,carbon,[x,4.911,.07],[x,4.911,1.949],.036)
        rod(g,carbon,[x,4.911,1.949],[x,4.398,1.949],.016)
      }
      box(g,carbon,0,4.33,1.949,5.58,.127,.186,.017)
      box(g,0xfffdea,0,4.259,1.949,5.467,.025,.146)
    }
  }else if(style==='pixel'){
    box(g,bark,0,2.237,-.162,w,4.46,.301)
    for(let i=0;i<10;i++)box(g,i%2?0xd29459:0xd79861,0,.229+.453*i,.014,w,.428,.177)
    for(const y of [.166,4.544])box(g,c,0,y,.143,w+.188,.328,.389)
    for(const s of sides)box(g,bark,s*(w/2-.153),2.381,.14,.427,4.829,.429)
    const span=w*.618
    box(g,bark,0,2.59,.186,span+.544,2.878,.144)
    pane(0,2.59,span,2.452,.276)
    for(let j=0;j<5;j++)box(g,0xf9ce8d,(j/4-.5)*span,2.59,.311,.134,2.538,.134)
    box(g,0xf9ce8d,0,2.49,.364,span,.123,.114)
    box(g,bark,0,1.226,.295,span+.647,.214,.528)
    for(const s of sides){
      box(g,0x583725,s*w*.411,3.555,.431,.396,.763,.213)
      box(g,0xffcd45,s*w*.411,3.558,.553,.249,.526,.087)
    }
  }else if(style==='ink'){
    // A concertina fold along the exposed edge. Leave the paper sky unobstructed.
    if(!side)pane(0,2.556,w,5.11)
    const ink=0xae8056
    for(const s of sides){
      const x=s*(w/2-.197)
      if(!side){
        tube(g,ink,[[x,0,.04],[x,3.04,.04],[x*.945,4.203,.04],[x*.767,4.86,.04]],.014)
        box(g,ink,x*.796,4.397,.04,.016,.92,.026)
        box(g,0xe46f55,x*.796,3.906,.04,.143,.143,.022).rotation.z=PI/4
      }
    }
    for(let i=0;i<3;i++){
      box(g,[0x899caa,0xe6b5a5,0xfffaef][i],0,.092,.092+i*.031,w,.182+.094*(2-i),.046)
    }
  }else if(style==='meadow'){
    const sandstone=0xb6997b,trim=0xecce9f,umber=0x59352c
    box(g,umber,0,2.367,-.207,w,4.741,.253,.031)
    if(side){
      for(let j=0;j<5;j++){
        box(g,0x80482d,0,.344+j*.864,0,w,.112,.659,.035)
        for(let k=0;k<36;k++){
          const x=w*((k+.5)/36-.5),height=.37+.381*(Math.sin(k*13+j*28)+1)*.5
          const color=[0x384757,0x8f433a,0x32665b,0x91643b,0xb76644,0x524068][(k+j*3)%6]
          box(g,color,x,.405+j*.864+height/2,.108,w/40,height,.331,.012)
          box(g,brass,x,.5+j*.864,.279,w/42,.038,.014)
        }
      }
      for(let j=0;j<4;j++)box(g,walnut,(j/3-.5)*w,2.4,.137,.216,4.69,.47,.015)
    }else{
      pane(0,2.635,w-.052,3.991,.01)
      const n=4,step=w/n
      for(let j=0;j<=n;j++){
        const x=w*(j/n-.5)
        cyl(g,sandstone,x,2.039,.156,.137,4.013,.187,10)
        for(const y of [.42,3.113])box(g,trim,x,y,.144,.479,.191,.43,.027)
        if(j===n)continue
        const mid=x+step*.5
        box(g,umber,mid,2.486,.113,.068,3.779,.081)
        for(const s of [-1,1]){
          const end=mid+s*step*.5
          for(const [k,r,tone] of [[0,.166,sandstone],[-.16,.039,trim]]){
            tube(g,tone,[[end,3.14+k,.142],[end-s*.381,3.736+k,.142],[mid+s*.658,4.224+k,.142],[mid,4.521+k,.142]],r,16)
          }
          rod(g,umber,[mid,4.374,.155],[mid+s*.614,3.836,.155],.036)
          rod(g,umber,[mid+s*.614,3.836,.155],[mid+s*.614,.747,.155],.031)
        }
        ring(g,brass,mid,3.589,.156,.308,.039,20)
      }
      for(const [y,height,color] of [[.283,.566,umber],[.629,.163,trim],[4.661,.45,sandstone]])box(g,color,0,y,.178,w,height,.401,.022)
    }
    box(g,brass,0,4.903,-.054,w+.003,.109,.567,.019)
  }else if(style==='anime'){
    if(side){
      box(g,navy,0,2.449,-.093,w,4.895,.166)
      for(let j=0;j<3;j++)box(g,j===1?pearl:0xdd263d,-2.621+j*1.911,2.439,.016,1.167,5.321,.068).rotation.z=-.413
      label(g,.028,2.608,.067,3.986,1.412,'ACP','#ffffff')
    }else{
      pane(0,2.417,w,4.665)
      for(const y of [.262,1.24,4.611])box(g,c,0,y,.09,w,.136,.216)
      for(let n=-2;n<=2;n++)box(g,c,n*w*.21,2.416,.129,.127,4.769,.158).rotation.z=.258
      box(g,0xef2936,0,4.818,.083,w,.22,.243)
    }
  }else if(style==='toy'){
    const n=side?2:3
    box(g,0xf1cb85,0,2.266,-.184,w,4.532,.359,.044)
    for(let j=0;j<n;j++){
      const x=w*((j+.5)/n-.5),width=w/n-.864
      box(g,0x286774,x,2.518,.122,width+.343,2.953,.284,.038)
      pane(x,2.518,width,2.581,.269)
      for(let k=0;k<3;k++)box(g,pearl,x+(k-1)*width/3,2.518,.318,.074,2.68,.128,.011)
      box(g,pearl,x,2.834,.322,width,.087,.138,.014)
      box(g,pearl,x,1.064,.183,width+.422,.179,.571,.022)
    }
    for(let j=0;j<2*n;j++){
      const x=w*((j+.5)/(n*2)-.5),col=[0x327a89,0x369f93,0x5196bd][j%3]
      box(g,col,x,.417,.039,w/(n*2)-.022,.833,.448,.037)
      box(g,0xc54d39,x,4.447,.026,w/(n*2)-.022,.416,.418,.018)
      for(let k=-2;k<=2;k++)cyl(g,0xc54d39,x+k*w/(n*10),4.694,.032,.117,.115)
    }
  }else if(style==='orbit'){
    pane(0,2.361,w,4.387)
    for(const y of [.376,4.493]){
      box(g,c,0,y,.126,w,.731,.621,.062)
      box(g,teal,0,y,.449,w-.253,.054,.035)
    }
    for(let j=-1;j<=1;j++){
      const x=j*(w/2-.41)
      box(g,carbon,x,2.394,.37,.563,3.701,.416,.072)
      for(const t of sides){
        for(const s of sides)if(Math.abs(j+s)<2)
          rod(g,0x8897a7,[x,2.421+t*.747,.153],[x+s*1.218,2.421+t*1.915,.153],.234,6)
        box(g,amber,x+t*.145,2.378,.587,.049,.674,.025)
      }
    }
  }
}
function surface(g,style,w,d,z,live){
  const [base,edge]=finishes[style]
  const toy=style==='toy',pixel=style==='pixel'
  const r=toy?.301:pixel?0:.044
  if(style==='ink'){
    for(let j=0;j<4;j++)box(g,[0xa1b0b6,0xfaf4e9,0xdf9c86,base][j],0,-.447+.128*j,z,w-.052*j,.13,d-.08*j,.015)
    for(const s of sides)box(g,0xbc9f83,s*(live?11.41:w/2-.41),.013,z,.019,.013,d-.611)
    return
  }
  box(g,edge,0,-.329,z,w,.651,d,r)
  box(g,base,0,-.096,z,w-.06,.193,d-.062,Math.min(r,.096))
  const half=live?24:w/2,len=live?Math.min(70,d):d
  const start=z-d*.5
  if(style==='pixel'||style==='studio'){
    const gap=pixel?.748:.616
    for(let j=1;j*gap<len;j++){
      const y=start+j*gap
      box(g,pixel?0xc68857:0xbcbab3,0,.007,y,2*half-.143,.008,pixel?.041:.013)
      for(let k=-half+.33+(j%3)*1.331;k<half;k+=4)box(g,pixel?0xc68857:0xbcbab3,k,.007,y-gap/2,pixel?.056:.014,.008,gap)
    }
  }else if(style==='toy'||style==='meadow'){
    if(live){
      if(style==='meadow'){
        for(let j=0;j<Math.floor(len/2);j++)box(g,0xc4ac8d,0,.007,start+2*j,2*half,.007,.021)
        box(g,0x803746,0,.014,start+len*.5,3.264,.01,len-.05)
        for(const s of sides)for(const x of [1.422,1.539])box(g,brass,x*s,.022,start+len*.5,.042,.006,len-.05)
        for(let j=0;j<16;j++){
          const y=start+j*2+.95
          for(let k=0;k<4;k++)box(g,0xd29b55,0,.023,y,.86,.006,.033).rotation.y=k*PI/4
          ring(g,0xd29b55,0,.023,y,.302,.012).rotation.x=PI/2
        }
      }
      return
    }
    for(const size of [2.934,3.184,3.824]){
      ring(g,style==='meadow'?0xd4b889:pearl,0,.001,start+5.811,size,.022,48).rotation.x=PI/2
    }
  }else{
    for(let j=1;j*2<len;j++)box(g,style==='orbit'?carbon:0xb5b3b0,0,.008,start+j*2,2*half-.17,.009,.029)
    for(let j=-half+2;j<half;j+=2)box(g,style==='orbit'?carbon:0xb5b3b0,j,.008,start+len/2,.029,.009,len-.15)
    for(const s of sides)box(g,style==='orbit'?teal:style==='anime'?0xe72740:amber,s*(live?4:6.997),.01,start+len*.5,.117,.01,len-.2)
  }
}
export function setDesign(g,style,{lead,wallZ,night=false,view,board}){
  const live=!lead
  const sky=exterior(style,0,night,view)
  if(live){
    const wall=group(g,0,0,wallZ-.21)
    box(wall,style==='ink'?0xf6efdf:finishes[style][1],0,10,-.296,158,20,.213)
    for(const s of sides){
      const gutter=board?(s<0?board.lEdge:board.rEdge)/board.unit:3.713
      const stretch=board?Math.max(1,(board.width/2/board.unit-gutter+.4)/16.412):1
      const bay=group(wall,s*(gutter+8.206*stretch),0,0)
      bay.scale.x=stretch
      if(board)bay.scale.y=Math.max(.85,(board.base-.3)/4.3)
      facade(bay,style,16.412,false,s===1?exterior(style,1,night,view):sky)
    }
    surface(g,style,142,154,wallZ+76.51,true)
  }else{
    surface(g,style,16,12,0,false)
    facade(group(g,0,0,-5.695),style,15.431,false,sky)
    const side=group(g,-7.693,0,0);side.rotation.y=PI/2
    facade(side,style,11.49,true,['studio','meadow','anime','ink'].includes(style)?sky:exterior(style,1,night,view))
    const base=group(g,lead.x,0,lead.z+.94*lead.scale)
    base.scale.set(lead.scale/1.1,1,lead.scale/1.1)
    const [floor,edge]=finishes[style]
    if(style==='orbit'||style==='ink'){
      const r=cyl(base,edge,0,.204,0,3.353,.421,3.39,style==='orbit'?8:48)
      r.scale.z=.776
      ring(base,style==='orbit'?teal:pearl,0,.42,0,3.176,.025,48).rotation.x=PI/2
      base.children.at(-1).scale.y=.776
    }else{
      box(base,edge,0,.152,0,6.213,.307,4.756,.043)
      box(base,style==='studio'?0x898b86:floor,0,.36,0,6.294,.119,4.781,.028)
    }
  }
  bake(g)
  environment(g,view?.props||style,lead,wallZ,night,board)
}
const lights={
  grove:[0xfffefe,0xf1e4d9,2.071,0xfff6e6,1.789,-6,12,7,0xfff0c6,1.09],
  studio:[0xf1f6ff,0xf6eae2,1.68,0xfff6e9,2.486,9,8,5,0xe0efff,2.18],
  pixel:[0xfff5e8,0xffdbb5,1.93,0xffe9c7,1.764,4,12,3,0xffb969,.631],
  ink:[0xfffffe,0xf6e9db,2.021,0xfff9ed,1.43,-7,6,1,0xcbdce1,1.195],
  meadow:[0xfff8f0,0xf6e4ce,1.908,0xfff2df,1.872,8,9,1,0xbad8ff,1.277],
  anime:[0xffeefb,0xfce6eb,1.793,0xfff3ef,2.027,-8,7,6,0xff9894,2.661],
  toy:[0xffffff,0xf7e8de,1.94,0xfff9ed,1.68,3,9,6,0xfff5da,1.095],
  orbit:[0xd8f3ff,0x84b2c4,1.68,0xc6e7ff,2.468,0,11,5,0x84fff7,2.892]
}
export function lighting(style,ambient,key,rim,day=true,home=false){
  const [sky,bounce,a,sun,b,x,y,z,edge,c]=lights[style]
  ambient.color.setHex(day?sky:0xa7b6d9)
  ambient.groundColor.setHex(day?bounce:0x998eaa)
  ambient.intensity=a*(day?1:.652)
  key.color.setHex(day?sun:style==='orbit'?0x9bdfff:0xffdcba)
  key.intensity=b*(day?1:.82)
  if(home&&style==='grove')key.position.set(4,13,8)
  else key.position.set(x,y,z)
  if(style==='grove')rim.position.set(3,4,-6)
  else rim.position.set(style==='orbit'?6.3:-x*.59,5,-8)
  rim.color.setHex(!day&&style==='grove'?0x95afff:edge)
  rim.intensity=c*(day?1:.87)
}
