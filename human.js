import {T,mesh,group,ball,tube,box,bake,tau,ring} from './art.js'
import {xyz,triangles} from './vendor/face-template.js'

// Horizontal sections from bottom to top. Offsets permit a non-cylindrical jaw,
// a tailored waist, calves, asymmetrical hair and a curved shoe toe.
export function loft(p,c,sections,n=16){
  const v=[],indices=[]
  sections.forEach(([y,w,d,z=0,x=0],i)=>{
    for(let j=0;j<n;j++){
      const a=tau*j/n
      v.push(x+w*Math.sin(a),y,z+d*Math.cos(a))
      if(!i)continue
      const b=(i-1)*n+j,e=(i-1)*n+(j+1)%n
      indices.push(b,e,b+n,b+n,e,e+n)
    }
  })
  const last=v.length/3-n
  for(let j=1;j<n-1;j++)indices.push(0,j+1,j,last,last+j,last+j+1)
  return surface(p,c,v,indices)
}
function surface(p,c,v,index){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return mesh(p,geo,c)
}
export function panel(p,c,points){
  const idx=[]
  for(let j=1;j<points.length-1;j++)idx.push(0,j,j+1,0,j+1,j)
  return surface(p,c,points.flat(),idx)
}
export function portrait(h,m,skin){
  const eyes=[],cut=m.chief?0:1+m.seed%3
  const hair=[0x302727,0x503025,0x362420,0x251f22][cut]
  const width=cut?.0194:.0208
  const v=xyz.map((x,i)=>i%3===0?x*width:(x+(i%3===1?-2.05:3.2))*.02045)
  surface(h,skin,v,triangles)
  ball(h,skin,0,.026,-.034,.155,.188,.154,28)
  // Hairline sweeps high over the forehead and down around the occiput.
  const cap=[],faces=[]
  for(let j=0;j<=10;j++)for(let k=0;k<40;k++){
    const a=k*tau/40, u=Math.cos(a)
    const b=.001+j/10*(1.64-.89*u+.12*Math.sin(3*a+cut))
    cap.push(.174*Math.sin(a)*Math.sin(b),.026+.21*Math.cos(b),-.036+.193*u*Math.sin(b))
    const r=j*40+k,t=j*40+(k+1)%40
    if(j)faces.push(r,t,t-40,r,t-40,r-40)
  }
  surface(h,hair,cap,faces)
  if(cut===1)ball(h,hair,0,.076,-.204,.116,.112,.101,20)
  if(cut===2)loft(h,hair,[[-.32,.173,.093,-.142],[-.12,.192,.118,-.132],[.12,.166,.124,-.078],[.2,.108,.109,-.071]])
  for(let j=0;j<8;j++){
    const s=j*.011
    tube(h,j%3===1?0x543b31:hair,[[.092,.151,.079-s],[.044,.183+s*.48,.103-s],[-.082,.156+s*.73,.112-s],[-.149,.079,.04-s]],.019)
  }
  for(const s of [-1,1]){
    ball(h,skin,.154*s,-.032,-.005,.028,.058,.03)
    ball(h,0xa36351,.165*s,-.026,.009,.014,.033,.012)
    if(cut===1)ball(h,0xe3d2b6,s*.161,-.081,.016,.011)
    const eye=group(h,.063*s,.012,.143)
    eye.rotation.y=.29*s
    ball(eye,0xefe5d7,0,0,-.002,.031,.011,.009)
    ball(eye,0x412e26,0,0,.007,.0104,.0102,.003)
    ball(eye,0x171414,0,0,.009,.0057,.006,.002)
    ball(eye,0xffffff,-.003,.004,.011,.002)
    tube(eye,0x653f32,[[-.033,-.002,.001],[-.016,.009,.006],[.003,.012,.007],[.032,.001,.002]],.0026)
    bake(eye);eyes.push(eye)
    tube(h,hair,[[s*.026,.046,.17],[s*.069,.054,.161],[s*.109,.043,.127]],.006)
    if(m.chief){
      ring(h,0x393738,.066*s,.011,.167,.048,.004).scale.y=.78
      tube(h,0x393738,[[s*.111,.018,.168],[s*.158,.018,.105],[s*.166,.012,-.016]],.003)
    }
  }
  if(m.chief)tube(h,0x393738,[[-.02,.016,.168],[0,.022,.183],[.02,.016,.168]],.004)
  tube(h,cut?0x974e45:0x874c41,[[-.049,-.126,.157],[-.018,-.131,.177],[0,-.13,.179],[.021,-.131,.176],[.049,-.126,.157]],.005)
  bake(h,eyes)
  return eyes
}
export function blazer(g,c,skin,trim,chief){
  const accent=chief?0x6e3538:trim
  loft(g,skin,[[.97,.156,.131],[1.14,.113,.127],[1.37,.113,.108,.031]])
  loft(g,c,[[-.125,.362,.243,-.021],[.07,.345,.232],[.392,.309,.208],[.749,.397,.26,.011],[.938,.437,.212],[1.018,.391,.165],[1.094,.152,.134]])
  // A shirt inset follows the chest rather than intersecting a flat bib.
  const flap=chief?0x414e61:0x657678
  for(const s of [-1,1]){
    panel(g,0xf3f3ef,[[0,1.113,.147],[s*.154,1.067,.149],[s*.102,.863,.268],[0,.748,.287]])
    panel(g,0xf7f8f3,[[0,1.011,.208],[s*.11,1.141,.098],[s*.188,1.04,.172],[s*.11,.933,.235]])
    panel(g,flap,[[s*.14,1.107,.131],[s*.305,.948,.196],[s*.191,.902,.242],[s*.173,.826,.261],[s*.101,.891,.251]])
    panel(g,flap,[[s*.159,.913,.238],[s*.259,.836,.233],[0,.493,.258],[0,.763,.291]])
    tube(g,0x212531,[[.131*s,.195,.221],[.23*s,.226,.18],[.323*s,.252,.077]],.009)
  }
  if(chief){
    panel(g,accent,[[-.047,1.018,.232],[.047,1.018,.232],[.023,.954,.25],[0,.728,.304],[-.025,.954,.25]])
    panel(g,accent,[[-.024,.959,.251],[.024,.959,.251],[.047,.814,.288],[0,.752,.299],[-.047,.814,.288]])
  }else tube(g,0xe0bb88,[[-.088,.993,.221],[0,.846,.289],[.088,.993,.221]],.005)
  box(g,0xe8ded3,.26,.763,.214,.124,.037,.012).rotation.z=.19
  for(let j=0;j<2;j++)ball(g,0x171922,0,.22+j*.194,.23,.02,.02,.012)
}
export function oxford(g){
  loft(g,0x272526,[[.008,.115,.266,.123],[.051,.12,.271,.123],[.067,.117,.267,.123]],20)
  loft(g,0x47362e,[[.064,.114,.262,.122],[.13,.115,.249,.115],[.177,.101,.154,.036],[.25,.094,.119]],20)
  for(let j=0;j<3;j++)box(g,0x211d19,0,.177+j*.015,.178-.025*j,.129,.012,.024,.004)
}
