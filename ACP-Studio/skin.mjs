#!/usr/bin/env node
// Optional offline tools. The browser and CLI use the very same contract.
import {readFileSync,lstatSync} from 'node:fs'
import {motionSchema,motionFormat,parseMotion} from './office/public/motion.js'
import {builtins,compileSkin,parseSkin,serialize,schema,maxBytes} from './office/public/skin.js'

import {auditFixtures,inspectLayout,diagnostic} from './office/public/placement.js'
const [cmd,...args]=process.argv.slice(2)
const usage='node skin.mjs list | schema [motion] | check <皮肤或动画文件…> | layout <皮肤文件> [宽 高 席位数]'
function check(file,dimensions){
  const st=lstatSync(file)
  if(!st.isFile()||st.size>maxBytes)throw Error('需要 512 KiB 以内的普通文件')
  const text=new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(file))
  if(JSON.parse(text).format===motionFormat){
    if(dimensions)throw Error('layout 仅用于场景皮肤')
    const d=parseMotion(text)
    console.log(JSON.stringify({file,id:d.id,name:d.name,version:d.version,clips:d.clips.length,bytes:st.size,valid:true}))
    return
  }
  const d=parseSkin(text),v=compileSkin(d)
  if(serialize(parseSkin(serialize(d)))!==serialize(d))throw Error('导入后导出结果不稳定')
  const audit=auditFixtures(v)
  if(dimensions){
    const [width,height,seats]=dimensions.length?dimensions.map(Number):[1289,665,7]
    if(dimensions.length&&dimensions.length!==3||![width,height,seats].every(Number.isInteger)||
      width<304||height<360||width>8192||height>8192||seats<1||seats>15)throw Error('需要宽 304–8192、高 360–8192、席位 1–15 的整数')
    const {board,posts,boxes,projected,issues}=inspectLayout(v,width,height,seats)
    console.log(JSON.stringify({file,id:d.id,valid:!issues.length,audit,width,height,seats,
      windows:[-board.lEdge,board.rEdge],wall:boxes,posts,projected,issues,messages:issues.map(diagnostic)}))
    if(issues.length)process.exitCode=1
    return
  }
  console.log(JSON.stringify({file,id:d.id,name:d.name,version:d.version,room:v.room,cast:v.cast,audit,
    mode:v.flat?'2D':'3D',desk:v.desk,bytes:st.size,valid:true}))
}
try{
  if(cmd==='list'){
    for(const [id,[name]] of Object.entries(builtins))console.log(id,name,compileSkin(id).flat?'2D':'3D')
  }else if(cmd==='schema'){
    console.log(JSON.stringify(args[0]==='motion'?motionSchema:schema,null,2))
  }else if(cmd==='layout'&&args.length){
    try{check(args[0],args.slice(1))}catch(err){console.error(JSON.stringify({file:args[0],valid:false,error:err.message,issues:err.issues}));process.exitCode=1}
  }else if(cmd==='check'&&args.length){
    for(const file of args){
      try{check(file)}catch(err){console.error(JSON.stringify({file,valid:false,error:err.message,issues:err.issues}));process.exitCode=1}
    }
  }else if(!cmd||cmd==='--help')console.log(usage)
  else throw Error(usage)
}catch(err){
  console.error(err.message)
  process.exitCode=1
}
