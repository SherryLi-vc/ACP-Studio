import {installMotion,parseMotion,motionFormat} from './motion.js'
import {inspectLayout,diagnostic} from './placement.js'
import {maxBytes,parseSkin} from './skin.js'
import {checkPicture} from './landscape.js'
import {installSkin,reloadSkins,entries,skinId} from './layout.js'

// The same import path is used in Studio and in standalone Office.
export async function importSkin(file,active=()=>true){
  if(file.size>maxBytes)throw Error('皮肤文件不能超过 512 KiB。')
  if(!file.name.endsWith('.json'))throw Error('请选择 .acpskin.json 或 .acpmotion.json 文件。')
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
  let kind
  try{kind=JSON.parse(text)?.format}catch{throw Error('文件不是有效的 JSON。')}
  if(kind===motionFormat){
    const data=parseMotion(text)
    if(active()&&installMotion(data))return {motion:data}
    return
  }
  const d=parseSkin(text)
  await checkPicture(d)
  // The installed revision remains untouched until both the standard matrix
  // and the current project frame pass. CLI uses the same placement solver.
  if(typeof document!=='undefined'){
    const canvas=document.getElementById?.('room')||document.getElementById?.('office')
    if(canvas?.clientWidth&&canvas.clientHeight){
      for(let n=1;n<=15;n++){
        const result=inspectLayout(d,canvas.clientWidth,canvas.clientHeight,n)
        if(result.issues.length)throw Error(diagnostic(result.issues[0]))
      }
    }
  }
  if(!active())return
  reloadSkins()
  const id=skinId(d),prior=entries.get(id)
  if(prior&&JSON.stringify(prior)===JSON.stringify(d))return id
  if(prior&&!confirm('用「'+d.name+'」更新「'+prior.name+'」？使用此皮肤的项目会一起更新。'))return
  return installSkin(d,prior)
}
