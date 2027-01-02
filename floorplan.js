// The first element of staff is the lead. Other agents stay in configuration
// order, left to right in each row. No routing decisions depend on agent IDs.
export function plan(n, ratio) {
  const portrait=ratio<1.07
  const back=portrait || n===1 || n===4 ? 1 : n===2?2:3
  const cols=portrait?2:4
  const rows=Math.ceil((n-back)/cols)+1
  const sizes=[back]
  let remaining=n-back
  for(let r=1;r<rows;r++){
    sizes.push(Math.floor(remaining/(rows-r)))
    remaining-=sizes[r]
  }
  const count=Math.max(...sizes)
  const worldMin=portrait?(count===1?6.7:10.54):count===1?10.5:count===2?13:count===3?16.45:21.48
  const standard=portrait?8.85+(rows-1)*4.58:rows===1?8.7:11.93+(rows-2)*4.9+(rows===2&&n!==7?1:0)+(rows>=3?1.26:0)+(rows>=4?.55:0)
  const h=Math.max(standard,worldMin/ratio),w=h*ratio
  const extra=h-standard
  const stageY=(portrait?5.64:5.41)+extra*(rows===1?.52:.325)+(rows>=4?.72:0)
  const depth=rows===1?0:(portrait?8.59:9.613)+(rows-2)*(portrait?8.6:8.83)+extra*.74
  const span=Math.min(6.85,Math.max(back===3?6.05:0,w*.293))
  const points=[]
  for(let row=0;row<rows;row++){
    const size=sizes[row]
    const spacing=size===1?0:row===0&&size===3?span:Math.min(portrait?7.8:7.25,w*(portrait?.51:.755)/(size-1))
    for(let k=0;k<size;k++){
      const col=!row&&size===3?[1,0,2][k]:k
      const chief=row===0&&!k
      const x=(col-(size-1)/2)*spacing
      const z=row*depth/(rows-1||1)+(chief?(portrait?.107:-.442):row===0?.197:0)
      const scale=chief?(portrait?1:1.084):portrait?.9:row===0?.991:Math.min(1,w*.055)
      points.push({x,z,row,scale,angle:portrait?0:-Math.sign(x)*(row?.039:.104)})
    }
  }
  return {points,h,w,stageY,depth,span,portrait,rows}
}

// All offsets use CSS pixels at the overview camera. World meshes and labels
// share these anchors, even if the seats have to shrink for a large team.
export function wallDial(width,size){
  const compact=width<450
  const panel=Math.round(Math.min(compact?88:120,Math.max(94,size*.486)))
  const height=compact?52:Math.round(Math.max(56,Math.min(66,size*.276)))
  const offset=Math.round(Math.min((width-panel)/2-8,Math.max(compact?115:134,size*.735,Math.min(194,width*.132))))
  const sign=Math.floor(Math.min(182,size*.644,2*offset-panel-(compact?16:40)))
  const diameter=Math.round(Math.min(height,Math.max(40,width*.052),offset*2-sign-24))
  const rise=compact?5:9
  return {offset,diameter,panel,height,sign,rise,edge:offset+panel*.5+(compact?8:22)}
}
export function clockAngles(now){
  const minute=now.getMinutes()+now.getSeconds()/60
  return [(now.getHours()%12+minute/60)*Math.PI/6,minute*Math.PI/30]
}

export function framing(n,width,height){
  const grid=plan(n,width/height)
  const unit=height/grid.h
  const stacked=width<800
  const centerY=stacked?110:Math.min(66,Math.max(48,unit*.87))
  function plaque(u){
    const size=Math.round(Math.min(264,Math.max(width<450?174:Math.min(244,Math.max(196,width*.155)),4.23*u)))
    const dial=wallDial(width,size)
    const cabinet=Math.min(dial.offset*.32,Math.max(width<450?19:26,u*.91))
    const z=.045,base=(centerY+dial.height*.5+10+cabinet*1.36)/u
    const y=(base-centerY/u+z/2)/Math.cos(Math.PI/6)
    return {x:0,y,z,size,base,cabinet,...dial}
  }
  // Fit projected heads (including ears), desks, captions and navigation independently.
  const bannerBottom=centerY+plaque(unit).height/2
  const clearance=width>1440?110:102
  const bottom=height<680?66:72
  // The back row needs headroom for the lead. The forward row has no lead
  // and can use the remaining floor down to the navigation safe area.
  const second=grid.rows===2
  const room=height-bannerBottom-bottom-clearance-(second?90:0)
  const u=Math.min(unit,room/(second?9.5:5.35))
  if(grid.rows===1||second&&u>=32){
    const scale=Math.max(8,u)
    const spare=Math.max(0,room-scale*(second?9.5:5.35))
    const pitch=second?90+4.21*scale+spare/2:0
    grid.h=height/scale;grid.w=width/scale
    grid.stageY=(bannerBottom+clearance+spare*(second?.25:.5))/scale+4.19
    grid.board=plaque(scale)
    grid.depth=(grid.rows-1)*pitch*2/scale
    for(const p of grid.points){
      p.z=p.row*pitch*2/scale+(!p.row?(p===grid.points[0]?-.442:.198):0)
      if(!grid.portrait&&p.x)p.x*=Math.min(1.45,unit/scale)
    }
    return grid
  }
  // When a full caption cannot fit in the gap above a head, reserve a side
  // column for it. Work backwards from the space between the header and nav.
  if(grid.rows>=2){
    // Narrow phones can give each desk its own row for small teams.
    // Split only when a full speech label and the walking aisle still fit.
    if(width<446&&n<=5&&(height-centerY-116)/n>=84){
      grid.rows=n
      grid.points.forEach((p,i)=>{p.row=i;p.angle=0})
    }
    const groups=Array.from({length:grid.rows},(_,r)=>grid.points.filter(p=>p.row===r).sort((a,b)=>a.x-b.x))
    const columns=Math.max(...groups.map(row=>row.length))
    const slot=(width-16)/columns
    const strip=centerY+44
    const heightPerRow=(height-strip-bottom)/grid.rows
    // Keep the name and state readable before giving spare width to the desk.
    const caption=Math.min(158,Math.max(104,slot*.44))
    const unit=Math.min(heightPerRow/5.06,slot/6.85,Math.max(8,(slot-caption-20)/4.55))
    if(unit>0){
      grid.h=height/unit;grid.w=width/unit
      grid.stageY=(strip+heightPerRow*.727)/unit
      grid.depth=(grid.rows-1)*heightPerRow*2/unit
      grid.span=slot/unit
      const label=Math.min(216,Math.round(slot-unit*4.55-20))
      groups.forEach((row,r)=>row.forEach((p,j)=>{
        const chief=p===grid.points[0]
        const rowSlot=r===0&&row.length===3?(width-16)/3:slot
        const sideWidth=r===0&&row.length===3?Math.min(label,Math.max(130,Math.floor((rowSlot-4.55*unit-26)*2/3))):label
        const spare=Math.floor(rowSlot-unit*4.55-sideWidth*.5-24)
        const centered=chief&&((row.length===1&&width/2>=2.22*unit+label+24)||(row.length===3&&spare>=(width>=1200?130:96)))
        p.x=centered?0:((j-(row.length-1)/2)*rowSlot-(sideWidth+6)*.5)/unit
        p.z=r*heightPerRow*2/unit
        p.sideLabel=centered&&row.length===3?Math.min(spare,sideWidth):sideWidth
        p.singleLine=heightPerRow<80
        p.short=heightPerRow<84
      }))
      grid.board=plaque(unit)
    }
  }
  return grid
}

