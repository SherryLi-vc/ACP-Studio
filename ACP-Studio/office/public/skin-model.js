// Geometry only. An imported model has no executable hooks or access to the DOM.
import {sideAnchor} from './placement.js'
import {T,mesh,group,bake} from './art.js'
const templates={
  box:new T.BoxGeometry(),sphere:new T.SphereGeometry(.5,16,12),
  cylinder:new T.CylinderGeometry(.5,.5,1,20),cone:new T.ConeGeometry(.5,1,20)
}
function triangles(vertices){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3))
  g.computeVertexNormals()
  return g
}
export function parts(parent,items,m={},x=0,y=0,z=0){
  const eyes=[]
  if(!items)return {eyes,ears:[]}
  const base=group(parent,x,y,z)
  for(const p of items){
    const geom=p.shape==='mesh'?triangles(p.vertices):templates[p.shape]
    const holder=group(base,...p.at)
    const color=p.color.startsWith('#')?parseInt(p.color.slice(1),16):m[p.color]
    const part=mesh(holder,geom,color)
    part.scale.set(...p.size)
    if(p.rotate)part.rotation.set(...p.rotate.map(v=>v*Math.PI/180))
    if(p.blink){bake(holder);eyes.push(holder)}
  }
  bake(base,eyes)
  return {eyes,ears:[]}
}
export function scenery(parent,model,wallZ=-5.67,board){
  if(!model)return
  const x=s=>board?sideAnchor(board,s):wallZ===-5.67?5.72:8.16
  parts(parent,model.left,{},-x(-1),2.32,wallZ+1.05)
  parts(parent,model.right,{},x(1),2.32,wallZ+1.05)
}
