// Resolve once for the whole page, including the embedded office. No network translation.
const key='acp.language'
export function resolveLocale(saved, languages=[]){
  if(saved==='en'||saved==='zh-CN')return saved
  for(const language of languages){
    if(/^zh(-|$)/i.test(language))return 'zh-CN'
    if(/^en(-|$)/i.test(language))return 'en'
  }
  return 'zh-CN'
}
function preferred(){
  if(typeof window==='undefined')return 'zh-CN'
  try{
    if(window.parent!==window && window.parent.document.getElementById('language'))
      return window.parent.document.documentElement.lang
  }catch{/* Standalone office or an unrelated parent. */}
  const lang=new URLSearchParams(location.search).get('lang')
  if(lang==='en'||lang==='zh-CN')return lang
  let saved
  try{saved=localStorage.getItem(key)}catch{}
  return resolveLocale(saved,navigator.languages?.length?navigator.languages:[navigator.language])
}
export const locale=preferred()
export const en=locale==='en'
export const t=(zh,english)=>en?english:zh
if(typeof document!=='undefined')document.documentElement.lang=locale
export function switchLanguage(project){
  const next=en?'zh-CN':'en'
  sessionStorage.setItem('acp.resume',JSON.stringify({project,locale:next}))
  localStorage.setItem(key,next)
  location.reload()
}
export function resumeProject(){
  try{
    const item=sessionStorage.getItem('acp.resume')
    sessionStorage.removeItem('acp.resume')
    const state=JSON.parse(item)
    if(state?.locale===locale && typeof state.project==='string')return state.project||'home'
  }catch{}
  return 'home'
}
