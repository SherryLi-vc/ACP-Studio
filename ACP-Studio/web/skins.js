import {t as tr} from './room/i18n.js'
// One local file in. The host retains the project and the event stream.
import {packs,reloadMotions,motionKey,changeMotion} from './room/motion.js'
import {icon} from './icons.js'
import {builtins} from './room/skin.js'
import {looks,readLook,saveLook,entries,reloadSkins,skinKey,removeSkin} from './room/layout.js'
import {importSkin} from './room/import-skin.js'
const $=id=>document.getElementById(id)
export function skinMenu({scope,modal,notify}){
  function label(){
    const k=readLook(scope())
    $('sceneName').textContent=$('lookLabel').textContent=looks[k][0]
    $('looks').title=tr('场景风格 · ','Scene · ')+looks[k][0]
  }
  function apply(k,save=true){
    if(save)saveLook(scope(),k)
    label()
    if(scope()==='home')window.dispatchEvent(new CustomEvent('cover-look',{detail:k}))
    else $('room').contentWindow.postMessage({look:k},location.origin)
  }
  window.addEventListener('storage',e=>{
    if(e.key===null||e.key===motionKey){
      reloadMotions()
      if($('dialog').open&&$('skinFile'))show()
    }
    if(e.key===null||e.key.startsWith(skinKey)||[scope(),'home'].some(k=>e.key==='acp.look/'+k)){
      reloadSkins()
      apply(readLook(scope()),false)
      if($('dialog').open&&$('skinFile'))show()
    }
  })
  function show(){
    reloadSkins();reloadMotions()
    const current=readLook(scope())
    modal('<h2>'+tr('场景风格','Office styles')+'</h2><div class="skin-tools"><span class="tiny">'+
      (scope()==='home'?tr('首页场景','Home screen'):tr('当前项目','Current project'))+'</span><span class="grow"></span>'+
      '<input type="file" id="skinFile" hidden accept=".json,application/json">'+
      '<button id="skinImport" class="text" title="'+tr('选择 .acpskin.json 或 .acpmotion.json 文件','Choose an .acpskin.json or .acpmotion.json file')+'">'+icon('import')+tr('导入皮肤或动画','Import a skin or animation')+'</button></div>'+
      '<div class="skin-shelf" id="animations"></div><div class="skin-shelf" id="mine"></div><div class="swatches" id="stockSkins"></div>')
    for(const {data,enabled} of [...packs].reverse()){
      const row=document.createElement('div'),on=document.createElement('button'),remove=document.createElement('button')
      on.className='text';on.setAttribute('aria-pressed',String(enabled))
      on.textContent=data.name+' · '+data.clips.length+tr(' 个动作',data.clips.length===1?' animation':' animations')
      on.title=enabled?tr('对本机所有场景停用','Disable for all scenes on this device'):tr('对本机所有场景启用','Enable for all scenes on this device')
      const status=document.createElement('span')
      status.className='tiny';status.textContent=enabled?tr('已启用','Enabled'):tr('已停用','Disabled')
      on.append(status)
      function change(value){
        try{changeMotion(data.id,value);show()}catch(e){notify(e.message)}
      }
      on.onclick=()=>change(!enabled)
      remove.title=tr('移除动画 ','Remove animation ')+data.name;remove.setAttribute('aria-label',remove.title)
      remove.className='text';remove.innerHTML=icon('close')
      remove.onclick=()=>{if(confirm(tr(`移除动画包「${data.name}」？`,`Remove animation pack “${data.name}”?`)))change()}
      row.append(on,remove);$('animations').append(row)
    }
    const input=$('skinFile'),trigger=$('skinImport')
    trigger.onclick=()=>input.click()
    input.onchange=async()=>{
      const f=input.files[0]
      if(!f)return
      input.value='';trigger.disabled=true
      const active=()=>input.isConnected&&$('dialog').open
      try{
        const key=await importSkin(f,active)
        if(key&&active()){
          if(key.motion){
            $('dialog').close()
            notify(tr(`已启用「${key.motion.name}」`,`Enabled “${key.motion.name}”`)+(key.motion.clips.some(c=>c.on==='manual')?tr('，点击办公室成员可播放新动作。','. Select a team member to play the new animation.'):tr('。','.')))
          }else{apply(key);$('dialog').close();notify(tr(`已导入「${looks[key][0]}」`,`Imported “${looks[key][0]}”`))}
        }
      }catch(e){if(active())notify(e.message)}finally{trigger.disabled=false}
    }
    function tile(k){
      const [name,hint]=looks[k]
      const b=document.createElement('button')
      b.type='button';b.dataset.look=k;b.title=hint
      b.setAttribute('aria-pressed',String(current===k))
      b.innerHTML='<canvas aria-hidden="true" width="312" height="264"></canvas><span></span>'
      b.lastChild.textContent=name
      b.onclick=()=>{apply(k);$('dialog').close()}
      return b
    }
    for(const [key,d] of [...entries].sort((a,b)=>Number(b[0]===current)-Number(a[0]===current))){
      const row=document.createElement('div'),remove=document.createElement('button')
      remove.className='text';remove.title=tr('移除 ','Remove ')+d.name;remove.setAttribute('aria-label',remove.title)
      remove.innerHTML=icon('close')
      remove.onclick=()=>{
        if(!confirm(tr(`从此浏览器移除「${d.name}」？原文件不受影响。`,`Remove “${d.name}” from this browser? The original file will stay intact.`)))return
        try{removeSkin(d);apply(readLook(scope()),false);show()}catch(e){notify(e.message)}
      }
      row.append(tile(key),remove);$('mine').append(row)
    }
    for(const k of Object.keys(builtins))$('stockSkins').append(tile(k))
    $('content').querySelector('[data-look][aria-pressed=true]')?.focus({preventScroll:true})
    window.dispatchEvent(new Event('show-cast'))
  }
  function step(direction){
    const keys=Object.keys(builtins)
    const index=keys.indexOf(readLook('home'))
    const from=index<0&&direction<0?0:index
    apply(keys[(from+direction+keys.length)%keys.length])
  }
  $('prevScene').onclick=()=>step(-1)
  $('nextScene').onclick=()=>step(1)
  $('sceneList').onclick=$('looks').onclick=show
  return label
}
