import {test} from 'node:test'
import assert from 'node:assert/strict'
import {paint,projectView} from '../ACP-Studio/web/quest.mjs'

function project(){
  return {id:'p',lead:'captain',phase:'active',candidate:false,
    agents:[{id:'qa',name:'Test',post:'QA',state:'running',skills:['review'],mcp:['Browser']},
      {id:'captain',state:'waiting'},{id:'build',state:'idle'}],
    tasks:[{id:'qa',deps:['build'],state:'RUNNING'},{id:'build',deps:[],state:'ACCEPTED'}]}
}
test('real IDs, topological waves, active loadout and no input mutation',()=>{
  const p=project(),before=structuredClone(p),s=projectView(p)
  assert.deepEqual(s.stages.map(t=>[t.id,t.wave]),[['build',1],['qa',2]])
  assert.equal(s.progress,0.5)
  assert.equal(s.party[0].id,'captain')
  assert.equal(s.party[1].mcp,'Browser')
  assert.equal(s.party[1].spell,3)
  assert.equal(s.halt,false)
  assert.deepEqual(p,before)
})
test('approval alone is not UAT, external snapshots never win, revisions roll back',()=>{
  const p=project()
  p.tasks[0].state='ACCEPTED'
  assert.equal(projectView(p).win,false)
  p.phase='review';p.candidate=true
  assert.equal(projectView(p).win,true)
  p.external=true
  assert.equal(projectView(p).win,false)
  p.external=false;p.phase='archived'
  assert.equal(projectView(p).win,false)
  p.phase='active';p.tasks[0].state='BLOCKED'
  const s=projectView(p)
  assert.equal(s.progress,0.5)
  assert.ok(s.blocked&&s.halt&&!s.win)
})

test('a stale heartbeat never drives attacks; independent jobs share a wave',()=>{
  const p=project()
  p.agents[0].state='unknown'
  p.tasks[0].deps=[]
  const view=projectView(p)
  assert.equal(view.halt,true)
  assert.deepEqual(view.stages.map(x=>x.wave),[1,1])
})

test('the battle, flag jump and rework all render with finite coordinates',()=>{
  const p=project()
  let pixels=0
  const ctx={save(){},restore(){},translate(){},scale(){},createLinearGradient(){return {addColorStop(){}}},
    fillRect(...args){assert.ok(args.every(Number.isFinite));pixels++}}
  for(const state of ['RUNNING','ACCEPTED','BLOCKED']){
    p.tasks[0].state=state
    p.candidate=state==='ACCEPTED'
    p.phase=p.candidate?'review':'active'
    paint(ctx,0.6,{...projectView(p),finish:0})
  }
  assert.ok(pixels>0)
})
