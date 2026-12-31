import {t as tr} from './i18n.js'
import {fixtureSchema,validateFields,auditFixtures,partBounds} from './placement.js'
// ACP Scene Skin v1. Pure data contract shared by the renderer, editor and CLI.
// No skin may supply code, file paths, network URLs, event names or project data.
export const builtins = {
  grove:['可爱动物','圆润小动物与浅木家具','#d6dfc9','#64806b','#c18a66'],
  pixel:['像素田园','像素农庄 · 风车、菜畦与逐帧小农夫','#f3dfa7','#39795d','#ce683d'],
  ink:['精灵伙伴','水彩研究所 · 元素精灵与植物温室','#e0f3dc','#398778','#db7759'],
  court:['三省六部','水彩朝堂 · 中书拟议、门下复核、尚书分办','#fff1d9','#8b372d','#cda464'],
  meadow:['魔法学院','星象自习室 · 尖拱窗、浮烛与魔法师','#f6ddab','#433851','#a65a39'],
  anime:['日式动漫','都市画室 · 长腿、立领制服与斜切窗','#f7e7de','#433e63','#cf6167'],
  toy:['积木小人','拼搭工坊 · 凸点积木、钳形手和可动关节','#f9e2b9','#dc6756','#298982'],
  studio:['写实空间','滨水事务所 · 真人比例与商务着装','#e3e5e4','#494947','#a97d5d'],
  orbit:['火柴人','线描工作室 · 墨线、方格纸与表情动作','#f8faf9','#27333d','#ed8a42']
}

export const planes=['ink','pixel','court','orbit']
export const solids=Object.keys(builtins).filter(k=>!planes.includes(k))
export const skies={forest:tr('林间空地','Forest clearing'),lagoon:tr('湖畔温室','Lakeside greenhouse'),academy:tr('高塔与群山','Towers and mountains'),field:tr('田野村舍','Farm cottages'),city:tr('滨水城市','Waterfront city')}
export const letters={envelope:tr('水彩信封','Watercolor envelope'),scroll:tr('官印卷轴','Sealed scroll'),pixel:tr('像素信件','Pixel letter')}
export const maxBytes=512*1024
export const format='acp.scene-skin'
const choice=values=>({type:'string',enum:values})
const word=maxLength=>({type:'string',minLength:1,maxLength,pattern:'^[^\\s<>\\x00-\\x1f\\x7f-\\x9f\\u202a-\\u202e\\u2066-\\u2069](?:[^<>\\x00-\\x1f\\x7f-\\x9f\\u202a-\\u202e\\u2066-\\u2069]*[^\\s<>\\x00-\\x1f\\x7f-\\x9f\\u202a-\\u202e\\u2066-\\u2069])?$'})
const rgb={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const core={
  format:{const:format},version:{const:1},fixtures:fixtureSchema,
  id:{type:'string',maxLength:40,pattern:'^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'},
  name:{...word(20),not:{enum:Object.values(builtins).map(v=>v[0])}},
  author:word(48),description:word(96),leadColor:rgb,teamColor:rgb,
  window:choice(Object.keys(skies)),
  panorama:{type:'string',maxLength:515000,pattern:'^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'}
}
const face={type:'array',minItems:16,maxItems:16,items:{type:'string',pattern:'^[.12345e]{16}$'},
  contains:{type:'string',pattern:'[12345e]'}}
// Local unit boxes, centered on named host anchors. Dimensions are full spans.
const xyz=(lo,hi)=>({type:'array',minItems:3,maxItems:3,items:{type:'number',minimum:lo,maximum:hi}})
export const mounts={head:1.18,leadHead:1.18,body:.66,leadBody:.66,desk:.32,left:1.24,right:1.24}
const primitive={
  type:'object',additionalProperties:false,required:['shape','at','size','color'],
  properties:{shape:choice(['box','sphere','cylinder','cone','mesh']),at:xyz(-1.24,1.24),size:xyz(.001,2.48),
    rotate:xyz(-360,360),color:{anyOf:[rgb,choice(['shirt','trim','fur'])]},blink:{type:'boolean'},
    vertices:{type:'array',items:xyz(-.5,.5),minItems:3,maxItems:768}},
  if:{properties:{shape:{const:'mesh'}}},then:{required:['vertices']},else:{not:{required:['vertices']}}
}
const model={type:'object',minProperties:1,additionalProperties:false,
  properties:Object.fromEntries(Object.keys(mounts).map(k=>[k,{type:'array',items:{$ref:'#/$defs/part'},minItems:1,maxItems:48}]))}
function flatDepthRules(){
  const noZ={not:{required:['dz']}}
  return {post:noZ,leadPost:noZ}
}
const arms=[
  {room:choice(planes),cast:choice(planes),desk:choice(planes),letter:choice(Object.keys(letters)),leadFace:face},
  {room:choice(solids),cast:choice(solids),model,lighting:choice(solids),props:choice([...solids.filter(k=>k!=='grove'),'none'])}
]
export const schema={
  $schema:'https://json-schema.org/draft/2020-12/schema',title:'ACP Scene Skin v1',$defs:{part:primitive},
  type:'object',additionalProperties:false,required:['format','version','id','name','room'],
  properties:{...core,room:choice(Object.keys(builtins)),cast:choice(Object.keys(builtins)),
    desk:arms[0].desk,letter:arms[0].letter,leadFace:face,model,lighting:arms[1].lighting,props:arms[1].props},
  oneOf:arms.map((a,i)=>({properties:{...a,...Object.fromEntries(Object.keys(arms[1-i]).filter(k=>!(k in a)).map(k=>[k,false]))}})),
  allOf:[{not:{required:['window','panorama']}},
    {if:{properties:{room:choice(planes)}},then:{properties:{fixtures:{properties:{
      ...flatDepthRules(),compact:{properties:flatDepthRules()}}}}}},
    {if:{required:['model']},then:{anyOf:[{required:['cast'],properties:{cast:{const:'grove'}}},
      {not:{required:['cast']},properties:{room:{const:'grove'}}}] }},
    {if:{required:['leadFace']},then:{anyOf:[{required:['cast'],properties:{cast:{const:'pixel'}}},
      {not:{required:['cast']},properties:{room:{const:'pixel'}}}]}}]
}
function fail(field,reason){throw Error(field+' · '+reason)}
function numbers(v,lo,hi){
  return Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>=lo&&n<=hi)
}
function checkModel(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length)fail('model',tr('需要有内容的模型对象','Expected a nonempty model object'))
  let count=0,vertices=0
  for(const [slot,parts] of Object.entries(data)){
    const k='model.'+slot
    if(!Object.hasOwn(mounts,slot)||!Array.isArray(parts)||!parts.length||parts.length>48)fail(k,tr('锚点未知或部件数量超出 1–48','Unknown anchor or part count outside 1–48'))
    for(const [i,p] of parts.entries()){
      const name=k+'['+i+']'
      if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(f=>!Object.hasOwn(primitive.properties,f))||
        !primitive.properties.shape.enum.includes(p.shape))fail(name,tr('几何类型或字段无效','Invalid shape or field'))
      const limit=mounts[slot]
      if(!numbers(p.at,-limit,limit)||!numbers(p.size,.001,2*limit)||p.at.some((x,j)=>Math.abs(x)+p.size[j]/2>limit+1e-8)||
         (p.rotate!==undefined&&!numbers(p.rotate,-360,360)))fail(name,tr('坐标或尺寸超出锚点范围 ±','Position or size outside anchor range ±')+limit)
      if(p.rotate&&partBounds(p).some(r=>r>limit+1e-7))fail(name,tr('旋转后超出锚点边界，可能穿模','Rotated part exceeds the anchor bounds'))
      if(typeof p.color!=='string'||!(/^#[0-9a-fA-F]{6}$/.test(p.color)||
          !['left','right'].includes(slot)&&['shirt','trim','fur'].includes(p.color)))fail(name,tr('颜色无效','Invalid color'))
      if(p.blink!==undefined&&(typeof p.blink!=='boolean'||!['head','leadHead'].includes(slot)))fail(name,tr('只有头部可以眨眼','Blinking is only supported on heads'))
      if(p.shape==='mesh'){
        const v=p.vertices
        if(!Array.isArray(v)||!v.length||v.length>768||v.length%3||!v.every(t=>numbers(t,-.5,.5)))fail(name,tr('每 3 个顶点构成一个三角面','Provide three vertices per triangle'))
        vertices+=v.length
      }else if(p.vertices!==undefined)fail(name,tr('只有 mesh 支持 vertices','Only mesh supports vertices'))
      if(++count>120||vertices>3072)fail('model',tr('模型超过 120 个部件或 1024 个三角面','Model exceeds 120 parts or 1024 triangles'))
    }
  }
}
export function pngBytes(url){
  const s=url.slice(22)
  let bin
  try{bin=atob(s)}catch{fail('panorama',tr('Base64 编码不完整','Invalid Base64'))}
  const data=Uint8Array.from(bin,x=>x.charCodeAt(0)),v=new DataView(data.buffer)
  if(bin.length<57||bin.slice(0,8)!=='\x89PNG\r\n\x1a\n'||bin.slice(12,16)!=='IHDR')fail('panorama',tr('需要 PNG 图片','Expected a PNG image'))
  const w=v.getUint32(16),h=v.getUint32(20)
  if(w<1||h<1||w>2048||h>1024)fail('panorama',tr('图片最大 2048 × 1024','Maximum size is 2048 × 1024'))
  let n=8,body=false
  while(n+12<=bin.length){
    const size=v.getUint32(n),type=bin.slice(n+4,n+8),end=n+8+size
    if(end+4>bin.length||!['IHDR','IDAT','IEND','PLTE','tRNS','sRGB','gAMA','cHRM','pHYs'].includes(type)
      ||(type==='IHDR'&&(n!==8||size!==13)))fail('panorama',tr('请让制作者重新导出无附加数据的静态 PNG','Re-export a static PNG without metadata'))
    let crc=-1
    for(let j=n+4;j<end;j++){
      crc^=data[j]
      for(let k=0;k<8;k++)crc=(crc>>>1)^(crc&1?0xedb88320:0)
    }
    if((~crc>>>0)!==v.getUint32(end))fail('panorama',tr('图片校验失败','Image checksum failed'))
    if(type==='IDAT')body=true
    n=end+4
    if(type==='IEND'){
      if(!size&&body&&n===bin.length)return data
      break
    }
  }
  fail('panorama',tr('图片不完整','Incomplete image'))
}
export function validate(d){
  if(!d||typeof d!=='object'||Array.isArray(d))fail('skin',tr('应为一个 JSON 对象','Expected a JSON object'))
  for(const k of schema.required)if(!Object.hasOwn(d,k))fail(k,tr('缺少必填项','Required field missing'))
  if(d.format!==format||d.version!==1)fail('format / version',tr('需要 acp.scene-skin 第 1 版','Expected acp.scene-skin version 1'))
  const arm=planes.includes(d.room)?arms[0]:arms[1]
  for(const [k,v] of Object.entries(d)){
    if(!Object.hasOwn(core,k)&&!Object.hasOwn(arm,k))fail(k.slice(0,40),tr('未知字段或与空间类型不兼容','Unknown field or incompatible room type'))
    const rule=Object.hasOwn(core,k)?core[k]:arm[k]
    if(rule.enum&&!rule.enum.includes(v))fail(k,tr('可选 ','Choose from ')+rule.enum.join(' / '))
    if(rule.type==='string'&&(typeof v!=='string'||(rule.maxLength&&[...v].length>rule.maxLength)
      ||(rule.pattern&&!new RegExp(rule.pattern).test(v))||rule.not?.enum.includes(v)||/[\n\r\u2028\u2029]/.test(v)))
      fail(k, k==='name'?tr('请使用 1 至 20 个字符，避开内置名称和首尾空格','Use 1–20 characters without reserved names or leading or trailing spaces'):k.endsWith('Color')?tr('颜色请使用 #RRGGBB','Use #RRGGBB for colors'):tr('格式不正确或超出长度','Invalid format or length'))
  }
  if(d.model!==undefined){
    if((d.cast||d.room)!=='grove')fail('model',tr('自定义部件使用 grove 骨架','Custom parts require the grove rig'))
    checkModel(d.model)
  }
  if(d.leadFace!==undefined){
    if((d.cast||d.room)!=='pixel')fail('leadFace',tr('需要像素角色','Requires a pixel character'))
    if(!Array.isArray(d.leadFace)||d.leadFace.length!==16||!d.leadFace.some(s=>typeof s==='string'&&/[12345e]/.test(s))||
      !d.leadFace.every(s=>typeof s==='string'&&s.length===16&&new RegExp(face.items.pattern).test(s)))fail('leadFace',tr('需要 16 × 16 的像素图','Requires a 16 × 16 pixel image'))
  }
  if(d.panorama){
    if(d.window)fail('window',tr('自带图片与内置窗景只能选一个','Choose a custom image or a built-in view'))
    pngBytes(d.panorama)
  }
  validateFields(d)
  auditFixtures(d)
  return d
}
export function parseSkin(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)fail('skin',tr('文件不能超过 512 KiB','File exceeds 512 KiB'))
  let value
  try{value=JSON.parse(text.replace(/^\uFEFF/,''))}catch{fail('skin',tr('无法解析 JSON，请检查逗号与引号','Invalid JSON. Check commas and quotes.'))}
  return validate(value)
}
export function serialize(d){
  const text=JSON.stringify(validate(d),null,2)+'\n'
  if(new TextEncoder().encode(text).length>maxBytes)fail('skin',tr('文件不能超过 512 KiB','File exceeds 512 KiB'))
  return text
}
export function compileSkin(entry){
  const d=typeof entry==='string'&&Object.hasOwn(builtins,entry)?{room:entry}:validate(entry)
  const room=d.room,flat=planes.includes(room),cast=d.cast||room
  return Object.freeze({...d,flat,cast,desk:d.desk||cast,
    letter:d.letter||({court:'scroll',pixel:'pixel'}[room]||'envelope'),
    props:d.props||(room==='grove'?'none':room),lighting:d.lighting||room,
    rig:flat?'ink':cast})
}
// Never mutate roster records. A project-provided uniform has priority.
export function costume(m,p){
  const color=m.color||(m.chief?p.leadColor:p.teamColor)
  const face=m.chief&&p.leadFace
  if(!p.model&&!face&&(!color||m.color))return m
  return {...m,...(p.model?{parts:p.model}:{}),...(color?{color,shirt:parseInt(color.slice(1),16)}:{}),...(face?{leadFace:face}:{})}
}
