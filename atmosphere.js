import {group,box,ball,cyl,bake,PI} from './art.js'
import {furnishing} from './library.js'

// Reserve only the perimeter for set dressing. No props in a courier aisle.
export function environment(g,style,lead,wallZ,night,board){
  const clearance=x=>board?Math.max(0,(x<0?board.lEdge:board.rEdge)/board.unit-3.713):0
  const live=!lead, z=live?wallZ:-5.67
  if(board&&board.width<620){g.userData.currents=[];return}
  const steps=g.userData.currents=[]
  const prop=(id,x,h,d=.78,yaw=0,wind=0)=>{
    const object=furnishing(g,id,live?x*1.58+Math.sign(x)*clearance(x):x,0,z+d,h,yaw,wind)
    if(wind)steps.push(t=>object.rotation.z=Math.sin(t*1.33+x)*wind)
  }
  if(style==='studio'){
    prop('palm',6.71,2.872,1.248,-.35,.009)
    prop('lamp',-6.654,2.879,1.428,.38)
    if(live||lead.scale>.79)prop('sofa',4.087,1.464,1.381,-.115)
  }else if(style==='meadow'){
    prop('lantern',5.85,1.35,1.039)
    prop('candles',-5.64,.791,1.044)
    for(const s of [-1,1]){
      prop('column',s*6.93,4.446,.659)
      for(let j=0;j<(live?5:3);j++){
        const candle=group(g),x=s*(live?4.984+clearance(s)+j*1.793:1.656+j*2.132)
        const y=3.383+.438*Math.cos(j*4+s*2.56)
        cyl(candle,0xffedc9,0,0,0,.063,.418)
        cyl(candle,0x9a5f23,0,-.225,0,.105,.04)
        cyl(candle,0x44312a,0,.224,0,.011,.074)
        ball(candle,0xffab23,0,.326,0,.062,.126,.066)
        ball(candle,0xfff5c6,0,.309,.048,.037,.084,.036)
        bake(candle)
        steps.push(t=>{
          candle.position.set(x+.062*Math.sin(t*.65+j),y+.121*Math.sin(t*1.558+j*3+s),z+.812)
          candle.rotation.z=.072*Math.sin(t*2.42+j)
        })
      }
    }
  }else if(style==='anime'){
    prop('palm',-6.269,3.134,1.349,.358,.014)
    prop('shelf',6.481,2.046,.984,-.405)
    prop('pot',4.89,1.254,1.438)
  }else if(style==='toy'){
    prop('pennant',6.395,2.834,1.296,-.314,.037)
    prop('topiary',-6.207,2.698,1.298,.514,.021)
    prop('toadstools',-5.544,.781,2.216,-.312)
  }
  const colors={meadow:[0xffc354,0xfff5cc,0xffdf8d],anime:[0xffb199,0xffe1e7,0xff977c]}[style]
  if(colors)for(let i=0;i<18;i++){
    const petal=group(g)
    const c=night?0xfff7d2:colors[i%colors.length]
    if(style==='meadow'){
      box(petal,c,0,0,0,.03,.166,.029,.012)
      box(petal,c,0,0,0,.127,.032,.03,.011)
    }else ball(petal,c,0,0,0,.042,.092,.016,7)
    bake(petal).castShadow=false
    const height=3.78+(i%4)*.28
    steps.push(t=>{
      const k=t
      const u=(i*.617+k*(.072+.007*(i%5)))%1
      const side=i%2?1:-1
      const center=live?side*(12+clearance(side)):0
      petal.position.set(center+(i*7.316%12)-6+Math.sin(i+k*.85)*.49+1.317*u,
        style==='meadow'?1.21+.75*height*u:.081+height*(1-u),z+.673+(i*3.34%2.384))
      petal.rotation.set(.59*Math.sin(i+k*2),i+k*1.12,.48+Math.cos(k*2.45+i)*.84)
    })
  }
  if(style==='toy'){
    const drum=group(g,live?8+clearance(1):4.612,0,z+1.687)
    for(let j=0;j<3;j++)box(drum,[0x4498cd,0xf45e3e,0xffc932][j],0,.362+j*.713,0,.713,.713,.713,.099).rotation.y=.113*j
    bake(drum)
    steps.push(t=>drum.rotation.z=.04*Math.sin(1.45*t))
  }
}
export function drift(g,t){
  if(g.userData.currents)for(const update of g.userData.currents)update(t)
}
