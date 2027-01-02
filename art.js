import * as T from './vendor/three.module.min.js'
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js'
import {mergeGeometries} from './vendor/BufferGeometryUtils.js'
export {T}
export const PI=Math.PI, tau=PI*2, cream=0xfff5d9, black=0x36212a, oak=0xc47743, gold=0xffbd43
let seed=3591
export const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
export function group(p,x=0,y=0,z=0){
  let g=new T.Group()
  p.add(g); g.position.set(x,y,z)
  return g
}
const materials=new Map(), shapes=new Map()
export function mat(c) {
  if(c?.isMaterial)return c
  if(!materials.has(c))materials.set(c,new T.MeshPhongMaterial({color:c,shininess:13,specular:0x101010}))
  return materials.get(c)
}
function shape(key,build){
  if(!shapes.has(key))shapes.set(key,build())
  return shapes.get(key)
}
export function mesh(p,geo,c,x=0,y=0,z=0){
  let m=new T.Mesh(geo,mat(c))
  m.position.set(x,y,z);p.add(m)
  m.castShadow=m.receiveShadow=!m.material.transparent && !m.material.isMeshBasicMaterial
  return m
}
export function box(p,c,x,y,z,w,h,d,r=0,s=2){
  const g=shape([w,h,d,r,s].join(),()=>r?new RoundedBoxGeometry(w,h,d,s,r):new T.BoxGeometry(w,h,d))
  return mesh(p,g,c,x,y,z)
}
export function ball(p,c,x,y,z,w,h=w,d=w,n=16){
  const g=shape('s'+n,()=>new T.SphereGeometry(1,n,Math.ceil(n*.72)))
  const m=mesh(p,g,c,x,y,z);m.scale.set(w,h,d);return m
}
export function cyl(p,c,x,y,z,r,h,b=r,n=24){
  return mesh(p,shape('c'+[r,h,b,n],()=>new T.CylinderGeometry(r,b,h,n)),c,x,y,z)
}
export function ring(p,c,x,y,z,r,t,n=32){
  return mesh(p,shape('t'+[r,t,n],()=>new T.TorusGeometry(r,t,8,n)),c,x,y,z)
}
export function tube(p,c,points,r,n=10){
  let curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)))
  return mesh(p,new T.TubeGeometry(curve,n,r,8),c)
}
export function texture(w,h,draw){
  const b=document.createElement('canvas')
  b.width=w;b.height=h
  draw(b.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(b)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
  return tex
}
export function picture(p,tex,x,y,z,w,h,flat=false,unlit=false){
  let type=unlit?T.MeshBasicMaterial:T.MeshLambertMaterial
  let m=mesh(p,shape('plane',()=>new T.PlaneGeometry(1,1)),new type({map:tex,transparent:true,depthWrite:false}),x,y,z)
  m.scale.set(w,h,1)
  if(flat)m.rotation.x=-PI/2
  if(!unlit)m.receiveShadow=true
  return m
}
const fade=texture(128,128,c=>{
  const grad=c.createRadialGradient(64,64,0,64,64,64)
  for(let [k,o] of [[0,.96],[.36,.74],[.7,.32],[1,0]])grad.addColorStop(k,'rgba(90,42,25,'+o+')')
  c.fillStyle=grad;c.fillRect(0,0,128,128)
})
export function shade(p,x,y,z,w,d,a=.34){
  let m=picture(p,fade,x,y,z,w,d,true,true)
  m.material.opacity=a;m.renderOrder=1
  return m
}
// Combine rigid toy parts into a single lit vertex-colour mesh per moving assembly.
const solid=new T.MeshPhongMaterial({vertexColors:true,shininess:15,specular:0x101010})
export function bake(g,skip=[]){
  const parts=[],old=[],local=new T.Matrix4(),inverse=new T.Matrix4()
  g.updateWorldMatrix(true,true)
  inverse.copy(g.matrixWorld).invert()
  function visit(o){
    if(skip.includes(o)||o.userData.sharedAsset)return
    if(o.isMesh && o.material.isMeshPhongMaterial && !o.material.map && !o.material.transparent && !o.material.vertexColors){
      const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
      local.multiplyMatrices(inverse,o.matrixWorld);geo.applyMatrix4(local)
      geo.deleteAttribute('uv')
      const col=new Float32Array(geo.attributes.position.count*3)
      for(let i=0;i<col.length;i+=3)o.material.color.toArray(col,i)
      geo.setAttribute('color',new T.BufferAttribute(col,3))
      parts.push(geo);old.push(o)
    }
    o.children.forEach(visit)
  }
  visit(g)
  if(parts.length){
    const merged=mesh(g,mergeGeometries(parts),solid)
    merged.userData.assembled=true
    old.forEach(o=>o.removeFromParent())
    parts.forEach(p=>p.dispose())
    return merged
  }
}
export function leaf(p,x,y,z,l,rz,ry=0,c=0x70ad56){
  const g=group(p,x,y,z);g.rotation.y=ry;g.rotation.z=rz
  // Curved blades with a raised central vein.
  const blade=shape('blade',()=>{
    const geo=new T.SphereGeometry(1,12,9)
    const a=geo.attributes.position
    for(let i=0;i<a.count;i++){
      let x=a.getX(i),y=a.getY(i),z=a.getZ(i)
      a.setXYZ(i,x*(.97-y*.27)*(1-.29*y*y),y,z*.61+(.98*y*y)-x*x*.29)
    }
    geo.computeVertexNormals();return geo
  })
  const b=mesh(g,blade,c,0,l*.49,0);b.scale.set(l*.234,l*.544,l*.148)
  b.rotation.x=.18
  ball(g,0xd4e786,0,l*.478,l*.104,l*.011,l*.275,l*.012,8).rotation.x=.178
  return g
}
export function plant(p,x,y,z,size=1,pot=cream,count=9){
  const g=group(p,x,y,z)
  g.scale.setScalar(size)
  shade(g,0,.011,0,.94,.79,.38)
  cyl(g,pot,0,.228,0,.32,.43,.235)
  cyl(g,pot,0,.438,0,.345,.085,.34)
  cyl(g,0x734430,0,.486,0,.3,.014)
  for(let i=0;i<count;i++){
    const a=i*2.4
    const radius=.12*(i%2+.44)
    const color=[0x267a61,0x60a74d,0x92c951,0x45ae79,0xb1cb56][i%5]
    leaf(g,radius*Math.sin(a),.47,radius*Math.cos(a),.49+.61*random(),.13+(i%4)*.326,a,color)
  }
  if(count===10){
    for(let j=0;j<3;j++){
      const x=j*.324-.31,y=1.19+.198*(j%2),z=.29+random()*.193
      tube(g,0x538650,[[0,.44,0],[x*.4,.87,.181],[x,y,z]],.02)
      flower(g,x,y,z,.154,j===0?0xff8861:cream).rotation.x=-.5
    }
  }
  return g
}
export function flower(p,x,y,z,r,color=cream){
  const g=group(p,x,y,z)
  ball(g,gold,0,0,r*.18,r*.4)
  for(let i=0;i<5;i++){
    let a=tau*i/5
    ball(g,color,r*.59*Math.sin(a),r*.59*Math.cos(a),0,r*.36,r*.47,r*.29,12).rotation.z=-a
  }
  return g
}
export function books(p,x,y,z,s=1,stack=3){
  let g=group(p,x,y,z)
  g.scale.setScalar(s)
  for(let j=0;j<stack;j++){
    let b=group(g,0,j*.145,0)
    b.rotation.y=(random()-.5)*.34
    const cover=[0xc1b097,0xb87959,0xb87959,0xa9bad9,cream,0x6d9f5f][Math.floor(random()*6)]
    box(b,cover,0,.072,0,.68,.145,.5,.025,1)
    box(b,cream,0,.075,.023,.65,.086,.477,.01,1)
  }
  return g
}
export function label(p,x,y,z,w,h,text,ink='#fff2c9',size=142){
  const tex=texture(640,192,(c,W,H)=>{
    c.fillStyle=ink;c.font='900 '+size+'px "Avenir Next","PingFang SC",sans-serif'
    c.textAlign='center';c.textBaseline='middle'
    c.fillText(text,W/2,H*.54,W*.95)
  })
  return picture(p,tex,x,y,z,w,h,false,true)
}
// Per-view materials and offscreen surface. Style changes never replace the
// scene, camera, rig, pending visits or activity stream.
export function painter(gl,scene){
  const materials=new Map(),originals=new WeakMap(),applied=new WeakMap()
  let style='grove'
  const filter={meadow:3,anime:4}
  const uniforms={frame:{value:null},px:{value:new T.Vector2()},mode:{value:0}}
  const pass=new T.Scene(),view=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const shader=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D frame;
    uniform vec2 px;
    uniform int mode;
    varying vec2 v;
    vec3 fetchAt(vec2 d){return texture2D(frame,v+d*px).rgb;}
    float gray(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
    void main(){
      vec4 base=texture2D(frame,v);
      if(base.a<.003){gl_FragColor=vec4(0.);return;}
      vec3 c=base.rgb;
      float l=gray(c);
      vec3 dx=fetchAt(vec2(1,0))-fetchAt(vec2(-1,0));
      vec3 dy=fetchAt(vec2(0,1))-fetchAt(vec2(0,-1));
      float outline=smoothstep(.22,.91,length(dx)+length(dy));
      bool lettering=abs(base.a-.75)<.003;
      if(!lettering&&(mode==3||mode==4)){
        vec3 hue=mix(vec3(l),c,mode==3?1.13:1.37);
        float bands=mode==3?13.:5.;
        float shade=floor(sqrt(l)*bands+.5)/bands;
        c=mix(hue,hue*(shade*shade+.023)/(l+.023),.49);
        if(mode==4)c*=vec3(1.,.962,1.04);
        c=mix(c,mode==3?vec3(.044,.036,.078):vec3(.045,.029,.077),outline*(mode==3?.28:.74));
        if(mode==4){
          vec2 p=fract(mat2(.87,-.5,.5,.87)*gl_FragCoord.xy/5.5)-.5;
          c*=1.-.15*(1.-smoothstep(.08,.23,length(p)))*(1.-smoothstep(.1,.53,l));
        }
      }
      gl_FragColor=vec4(clamp(c,0.,1.),lettering?1.:base.a);
      #include <colorspace_fragment>
    }`})
  pass.add(new T.Mesh(new T.PlaneGeometry(2,2),shader))
  let surface
  function refresh(){
    scene.traverse(o=>{
      if(!o.isMesh||o.userData.sharedAsset||o.material.map||o.material.transparent)return
      if(!originals.has(o)||o.material!==applied.get(o)){
        if(!o.material.isMeshPhongMaterial)return
        originals.set(o,o.material)
      }
      const plain=originals.get(o)
      if(!['toy','studio','orbit'].includes(style)){o.material=plain;applied.set(o,plain);return}
      const key=style+plain.uuid
      if(!materials.has(key)){
        const opts={color:plain.color,vertexColors:plain.vertexColors}
        const material=style==='studio'||style==='orbit'?
          new T.MeshStandardMaterial({...opts,roughness:style==='studio'?.58:.36,metalness:style==='studio'?.036:.22}):
          new T.MeshPhongMaterial({...opts,shininess:58,specular:style==='toy'?0x838383:0x535353})
        materials.set(key,material)
      }
      o.material=materials.get(key)
      applied.set(o,o.material)
    })
  }
  function set(id){
    style=id
    uniforms.mode.value=filter[id]||0
    if(surface){surface.dispose();surface=null;uniforms.frame.value=null}
    refresh()
    gl.shadowMap.needsUpdate=true
  }
  function draw(camera){
    if(!uniforms.mode.value){gl.render(scene,camera);return}
    const canvas=gl.domElement
    const scale=Math.min(1,1840/canvas.width)
    const width=Math.max(1,Math.round(canvas.width*scale)),height=Math.max(1,Math.round(canvas.height*scale))
    if(!surface){
      surface=new T.WebGLRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter})
      uniforms.frame.value=surface.texture
    }
    if(surface.width!==width||surface.height!==height)surface.setSize(width,height)
    uniforms.px.value.set(1/width,1/height)
    gl.setRenderTarget(surface)
    gl.render(scene,camera)
    gl.setRenderTarget(null)
    gl.render(pass,view)
  }
  return {draw,set,refresh}
}
// A shared exterior keeps style changes consistent between the cover and the live view.
import {windowLayer} from './landscape.js'
export function exterior(id,offset=0,night=false,view){
  const tex=texture(1024,384,(c,w,h)=>{
    const space=id==='orbit',painted=id==='meadow'||id==='ink'||id==='grove'
    const sky={night:'#303c54',orbit:'#172939',ink:'#c9d4d1',meadow:'#c9eef4',anime:'#fae2d4',
      pixel:'#b5e6ec',toy:'#d8f2ee',studio:'#e6edf1',grove:'#f4fbff'}
    c.fillStyle=sky[id];c.fillRect(0,0,w,h)
    const disk=(x,y,r,tint)=>{c.fillStyle=tint;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
    if(space){
      for(let i=0;i<74;i++)disk((i*149)%w,(i*i*23)%h,i%3===0?1.6:.85,'#f5f7f3')
      if(offset)return
      disk(742,112,64,space?'#88b7ca':'#faf4db')
      if(space){
        c.strokeStyle='#c0dddd';c.lineWidth=5;c.beginPath();c.ellipse(742,112,111,14,-.29,0,tau);c.stroke()
        return
      }
    }
    if(painted||id==='toy'||id==='pixel'){
      if(id==='meadow'){
        const sky=c.createLinearGradient(0,0,0,256)
        sky.addColorStop(0,'#64bcdd');sky.addColorStop(1,'#fffbdc')
        c.fillStyle=sky;c.fillRect(0,0,w,h)
        for(let j=0;j<7;j++){
          const x=(j*385+offset*43)%1122-62,y=38+(j*77)%103
          for(let a=-3;a<=3;a++)disk(x+24*a,y+Math.sin(a*2)*6,31-4*Math.abs(a),'#fffdef')
          c.fillStyle='#fffdef';c.fillRect(x-120,y+11,222,6)
        }
        for(let i=0;i<11;i++){
          const x=i*115-50,h=53+(i*23)%92
          c.fillStyle=i%2?'#82bac4':'#96c8cf';c.beginPath()
          c.moveTo(x-124,235);c.lineTo(x,h);c.lineTo(x+135,235);c.fill()
          c.fillStyle='#fcf6e4';c.beginPath();c.moveTo(x-29,h+(235-h)*.234)
          c.lineTo(x,h);c.lineTo(x+33,h+(235-h)*.245);c.lineTo(x+5,h+16);c.fill()
        }
      }
      if(id==='pixel'){
        for(let j=0;j<7;j++){
          c.fillStyle='#f7fff0';const x=(j*319+offset*114)%1104-32,y=28+(j*83)%102
          c.fillRect(x,y,128,16);c.fillRect(x+32,y-20,48,20)
        }
      }
      const palette=id==='ink'?['#aebeb8','#78988c','#496966']:id==='pixel'?['#92cdc0','#69b690','#509570']:
        id==='toy'?['#fcdea6','#9cccc7','#68b7a1']:['#b5d9ca','#84be9c','#67a07c']
      for(let k=0;k<3;k++){
        c.beginPath();c.moveTo(0,h)
        const step=id==='pixel'?32:4
        for(let x=0;x<=w;x+=step){
          const y=169+76*k+Math.sin(x*.009+k*2+offset*2.16)*49+Math.cos(x*.024)*21
          if(id==='pixel'){c.lineTo(x,Math.round(y/25)*25);c.lineTo(x+step,Math.round(y/25)*25)}
          else c.lineTo(x,y)
        }
        c.lineTo(w,h);c.fillStyle=palette[k];c.fill()
      }
      if(id==='pixel'){
        for(let i=0;i<21;i++){
          const x=i*52,y=272+(i*11)%72
          c.fillStyle='#365e50';c.fillRect(x,y,10,123)
          for(let j=0;j<4;j++){
            c.fillStyle=j%2?'#398064':'#4e9460'
            c.fillRect(x-9*j,y-35+j*18,10+j*18,22)
          }
        }
      }
      return
    }
    for(let j=0;j<2;j++)for(let i=0;i<11;i++){
      const x=i*111-42,y=139+j*99+(37*i*i+11*j)%124
      const width=79+(i*29+j*7)%56
      c.fillStyle=night?(j?'#283449':'#46556a'):id==='anime'?(j?'#aa9cbd':'#d4c1ce'):
        id==='studio'?(j?'#a4b4bf':'#ccd3d9'):(j?'#cbdedb':'#dcebe8')
      c.fillRect(x,y,width,h)
      c.fillStyle=night?'#ffecad65':'#fafdfd5c'
      for(let k=0;k<4;k++)for(let n=0;n<7;n++){
        if(!night||(n+i*3+k)%5>2)c.fillRect(x+8+k*(width-10)/4,y+13+27*n,(width-21)/5,13)
      }
    }
  })
  if(typeof window==='undefined')return tex
  tex.minFilter=T.LinearFilter
  tex.userData.view=view
  return windowLayer(tex,id,offset,night)
}
