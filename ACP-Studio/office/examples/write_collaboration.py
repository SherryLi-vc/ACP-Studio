"""Generate a synthetic exchange in the public collaboration contracts. No CLI calls."""
from datetime import datetime, timezone
from pathlib import Path
import json,sys
import time

now=time.time_ns()//1000000

def date(age):
    return datetime.fromtimestamp((now-age)/1000,timezone.utc).isoformat()

def thread(key,pending):
    return dict(projectId='shop',threadId=key,status='running',waitingForInput=pending,
                pendingBackgroundTasks=[],blockedOnThreadWait=False)

def worker(dispatch,task,done):
    stage='done' if done else 'working'
    brief=dict(runId='release',dispatchId=dispatch,taskId=task)
    projection=dict(**brief,host=dict(id='local',kind='local'),stage=dict(activity=stage),
                    liveness=dict(verdict='live',source='agent_status',observedAt=now),
                    evidence=dict(liveStatus='fresh',lastObservedAt=now),
                    outcome='succeeded' if done else 'in_progress',attention=dict(categories=[]))
    return dict(**brief,workerState='succeeded' if done else 'ready',
                dispatchStatus='completed' if done else 'dispatched',projection=projection)

packet={
 'version':1,'example':True,
 'project':dict(at=now,source='演示进度',stage='上线前检查',summary='检查手机上的注册按钮是否好用。',
                done='按钮已经调大了。',next='请两位用户试用。'),
 't3':dict(at=now,list=[thread('t1',False),thread('t2',True)],
           shells=[dict(id='t1',projectId='shop',activityRunStatus='running',activeRunId='r1')]),
 'orca':dict(at=now,hostId='local',list=dict(ok=True,result=dict(workers=[
              worker('d1','ship',True),worker('d2','ui',False)])),
             inbox=dict(ok=True,result=dict(messages=[
              dict(id='m1',run_id='release',type='dispatch',from_handle='dispatch:d1',to_handle='dispatch:d2',created_at=date(40000)),
              dict(id='m2',run_id='release',type='worker_done',from_handle='dispatch:d2',to_handle='dispatch:d1',created_at=date(9000))])))
}
folder=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path.home()/'.acp-studio'/'samples'
if folder.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
    raise SystemExit('Choose a directory outside the package')
folder.mkdir(mode=0o700,parents=True,exist_ok=True)
cfg=folder/'collaboration.json'
if not cfg.exists():
    with cfg.open('xb') as f:f.write(Path(__file__).with_name('collaboration.json').read_bytes())
p=folder/'collaboration-input.json'
if p.is_symlink() or p.exists() and json.loads(p.read_text()).get('example') is not True:
    raise SystemExit('Reserved sample path already in use')
tmp=p.with_suffix('.tmp')
with tmp.open('x',encoding='utf8') as f:
    json.dump(packet,f,ensure_ascii=False)
tmp.replace(p)
print('Synthetic sample ready for 30 seconds. Use --observe',cfg)
