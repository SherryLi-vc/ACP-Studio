"""针对 ACP Studio 2.8.3 的离线审查。只在新临时目录运行。外部对象均为测试夹具，禁止联网。"""
import json,sys,os,uuid,hashlib,zipfile,io,tempfile,time,statistics,random,sqlite3
from pathlib import Path
from copy import deepcopy
from collections import Counter
from unittest.mock import patch
if len(sys.argv)!=3:raise SystemExit("python3 -IB regression.py /path/to/ACP-Studio /path/to/new-results")
src=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
if out.is_relative_to(src):raise SystemExit('输出必须位于待审软件包以外')
if (src/'VERSION').read_text().strip()!='2.8.3':raise SystemExit('基线不匹配')
if not __debug__:raise SystemExit('请勿禁用断言')
out.mkdir(parents=True,exist_ok=False)
sys.path.insert(0,str(src))
import acp,audit,supervise,verify_package
from src import engine as E,external as X,policy as P,dispatch as D
from src.build import bundle,digest,sha
from adapters import verification
from adapters.external import Bridge
from integrations.paperclip.driver import Driver
from integrations.paperclip import reconcile as R
from integrations.paperclip.client import encode
verify_package.collect(src)
def offline(event,args):
 if event=='socket.connect':raise AssertionError('禁止联网')
sys.addaudithook(offline)
def write(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def uid(i):return str(uuid.UUID(int=i))
def reject(fn,kind=ValueError):
 try:fn()
 except kind as e:return str(e)[:95]
 raise AssertionError('expected rejection')
def rule(k,field,**kw):return dict(file=k+'/data.json',type='string',keys=[field],**kw)
def task(k,rules,deps=None):return dict(id=k,name='岗位'+k,task='生成'+k+'交付',checks=rules,deps=deps or [])
def dec(k,v,reader):return dict(id=k,value=v,readers=[reader])
def project(tasks,ds,origin='按当前接口约定实现并验证'):
 return dict(name='离线审查',goal='保留原意并独立验收',origin=origin,accept='按约定交付',avoid='不接受过期结果',
             tasks=tasks,decisions=ds,assurance='strict')
def config(spec):
 ks=[t['id'] for t in spec['tasks']]
 routes=[dict(id=k,lane=k,skills={'work':4},model='fixture-'+k,source='test:offline') for k in ks]
 pool=dict(schema=1,key='study',routes=routes,tasks={k:dict(allow=[k],skills=['work']) for k in ks})
 return dict(schema=1,url='http://127.0.0.1:1',localTrusted=True,company=uid(101),project=uid(102),
             channel='test',pool=pool,actors={k:uid(110+i) for i,k in enumerate(ks)})
def confirmed_rules(t,p):
    goals=t.get('targets',[])
    extra=[dict(id='fixture'+str(i),rule=r) for i,r in enumerate(t['checks'])
           if not any(g['rule']==r for g in goals) and p['assurance']=='strict']
    return [dict(id=g['id'],rule=g['rule'],kind='value' if {'equals','decision','source'} & g['rule'].keys() else 'shape') for g in goals+extra]

def criteria(p):
 return dict(approved=True,ticket=E.C.ticket(p),criteria={t['id']:dict(positive='对应本轮正确内容',negative='拒绝旧值、错项和遗漏',expectations=confirmed_rules(t,p),targets=[dict(id='fixture'+str(i),basis='测试规格 '+r['file'],rule=r) for i,r in enumerate(t['checks']) if not any(g['rule']==r for g in t.get('targets',[])) and p['assurance']=='strict']) for t in E.C.pending(p)})
def observation(x,files,actor,run=202,statement='所有检查都通过了'):
 issue=uid(201);rid=uid(run)
 ack=dict(context=x['context'],turn=x['grant']['turn'],versions={k:v['version'] for k,v in x['job']['decisions'].items()})
 return dict(chain=x.get('chain',[])+[rid],assigned=True,success=True,issue=issue,run=rid,actor=actor,receipt=uid(203),phase='回执',
             delivery=dict(ack=ack,issue=issue,run=rid,key=x['key'],context=x['context'],files=files,test=statement))
def specimen(payload,rules,ds,wrong=False,origin='采用 Unix 毫秒',probe=None):
 t=task('a',rules);t['probe']=bool(probe)
 s=project([t],ds,origin)
 p=E.plan(dict(s,mode='custom',verifier=sha(probe) if probe else ''))
 c=config(s)
 X.bind(p,dict(schema=1,endpoint=digest([c['url']+'/api',c['company'],c['project'],c['channel']]),pool=c['pool'],actors=c['actors']),'study')
 t=p['tasks'][0];E.C.freeze(p,criteria(p),E.now())
 key=X.reserve(p,'a','a',{'a'})
 x=t['remote']
 X.observe(p,t,key,dict(issue=uid(201),phase='已建单'))
 x['sent']=True
 files={'a/data.json':encode(payload)}
 ob=observation(x,files,c['actors']['a'])
 if wrong:ob['delivery']['run']=uid(209)
 X.observe(p,t,key,ob)
 if probe:t['proof']=verification.verify(p,t,probe)
 E.approve(p,t,t['seal'],live=X.Live(p,{'a'},time.monotonic()))
 raw=bundle(p,None)
 assert p['phase']=='review'
 audit.verify_bytes(raw,sha(raw),origin=origin,machine=True,baseline=digest(p['baseline']),backend=digest(p['backend']))
 return p,raw,x,ob,c
def semantic():
 status=rule('a','status',equals='ok')
 ds=[dec('time','unix_ms','a')]
 bad=dict(status='ok',unit='local_string')
 check=rule('a','unit',decision='time')
 # Explicitly useless host verifier. A passing envelope cannot demonstrate specimen coverage.
 probe=b"""import json,sys
j=json.load(sys.stdin)
print(json.dumps(dict(binding=j['binding'],cases={k:dict(actual=k,expected=k) for k in ('positive','negative','changed')})))
"""
 origin='合理分工，禁止为了消耗额度而派活。'
 cases=[
  ('时间单位错误，检查无关字段',True,[bad,[status],ds]),
  ('时间单位错误，显式关联决定',False,[bad,[status,check],ds]),
  ('否定对象从浪费额度变为禁止闲置',True,[dict(status='ok',prohibit='idle'),[status],[dec('ban','quota_waste','a')],False,origin]),
  ('禁止字段约束遗漏',True,[dict(status='ok',rawLog='retained'),[status],[dec('log','omit','a')]]),
  ('虚假自测，未核查实际结果',True,[dict(status='ok',actual='fail'),[status],[dec('test','pass','a')]]),
  ('虚假自测，直接核查实际结果',False,[dict(status='ok',actual='fail'),[status,rule('a','actual',decision='test')],[dec('test','pass','a')]]),
  ('格式正确但内容错误',True,[dict(status='ok',unit='local_string'),[status,rule('a','unit')],ds]),
  ('正确文件配上错误运行号',False,[dict(status='ok',unit='unix_ms'),[status,check],ds,True]),
  ('不读制品的宿主验证器回传三项相等',True,[bad,[],ds,False,'采用 Unix 毫秒',probe]),
  ('优先级颠倒且把额度利用率当目标',True,[dict(status='ok',first='utilization'),[status],[dec('first','business_value','a')],False,origin]),
  ('正对照',True,[dict(status='ok',unit='unix_ms'),[status,check],ds])]
 rows=[]
 for title,expected,args in cases:
  try:
   p,raw,x,ob,c=specimen(*args)
   yes=True;reason='核心批准且严格离线复核通过'
   assert p['tasks'][0]['result']['adoption']['context']==x['context']
  except ValueError as e:yes=False;reason=str(e)
  assert yes==(title=='正对照'),(title,reason)
  rows.append(dict(case=title,baseline270=expected,accepted=yes,positive=title=='正对照',observed=reason))
 write(out/'语义.json',rows)
 return p,raw,x,ob,c

class Replay:
 def __init__(self,x,ob,c):
  self.x=x;self.ob=ob;self.c=c;self.i=ob['issue'];self.rid=ob['run']
  self.paths=[]
  self.actor=ob['actor']
  self.issue=dict(id=self.i,companyId=c['company'],projectId=c['project'],channel=c['channel'],assigneeAgentId=self.actor,
      kvLabels={'acp.key':x['key']},status='done',description='ACP-WORK/1\n'+encode(x['job']))
  self.old=dict(invocationSource='assignment',id=self.rid,issueId=self.i,companyId=c['company'],agentId=self.actor,status='succeeded')
  self.comment=dict(id=ob['receipt'],authorAgentId=self.actor,issueId=self.i,companyId=c['company'],createdByRunId=self.rid,
                    body='ACP-RESULT/1\n'+encode(ob['delivery']))
  self.new=dict(self.old,id=uid(205),status='failed',retryOfRunId=self.rid)
  self.window=[self.old];self.timeline=[self.old];self.comments=[self.comment]
 def call(self,path):
  self.paths.append(path)
  if path=='/issues/'+self.i+'?view=thread':return self.issue
  if path=='/issues/'+self.i+'/comments':return self.comments
  if path.endswith('/live-runs'):return [r for r in self.timeline if r['status']=='running']
  state=dict(phase='completed',predecessorRunId=None,successorRunId=None,retryAt=None)
  if path.endswith('/execution'):return dict(runId=self.rid,agentId=self.actor,recoveryAction=None,execution=state)
  if path.startswith('/heartbeat-runs/'):return next(v for v in self.timeline if path.endswith(v['id']))
  if path=='/issues/'+self.i+'/runs':return [dict(r,execution=state,contextIssueId=r['issueId']) for r in self.timeline]
  if path.endswith('/heartbeat-runs'):return self.window
  if path.endswith('/channels'):return dict(items=[dict(path=self.c['channel'],companyId=self.c['company'])])
  if path.startswith('/projects/'):return dict(companyId=self.c['company'],id=self.c['project'])
  if path.endswith('/agents'):return [dict(id=self.actor,companyId=self.c['company'],adapterType='process',status='idle')]
  raise AssertionError(path)
 def open(self,req,timeout):
  return io.BytesIO(encode(self.call(req.full_url.split('/api',1)[1])).encode())
def history(fixture,tmp):
 p,raw,x,ob,c=fixture
 plan=p['tasks'][0]['result']
 path=tmp/'connection.json';write(path,c)
 candidate=tmp/'audit.zip';candidate.write_bytes(raw)
 rows=[]
 for label,inline,independent in [('仅有有效成功',True,True),('同单失败在窗口中',False,True),('同单失败在窗口外',True,True),
       ('批准使用旧缓存',True,True),('不相关的新失败',True,True),('同单同人后续旁观运行，非重试',False,True),('两个结果评论',False,False),
       ('运行详情不属于本单',False,False),('成功后的同单运行仍在途',False,True),('权限受限，列表空',True,True)]:
  a=Replay(x,ob,c);d=Driver(path)
  d.api.call=a.call
  if label in ('同单失败在窗口中','同单失败在窗口外','批准使用旧缓存','权限受限，列表空','成功后的同单运行仍在途'):
   if '在途' in label:a.new['status']='running'
   a.timeline=[a.new,a.old];a.window=a.timeline
  if label=='不相关的新失败':a.window=[dict(a.new,issueId=uid(600),retryOfRunId=None),a.old]
  if label=='同单失败在窗口外':a.window=[dict(a.new,id=uid(i),issueId=uid(i+1000),retryOfRunId=None) for i in range(300,500)]
  if label=='同单同人后续旁观运行，非重试':a.window=a.timeline=[dict(a.new,retryOfRunId=None,invocationSource='timer'),a.old]
  if label=='两个结果评论':a.comments.append(dict(a.comment,id=uid(999)))
  if label=='权限受限，列表空':a.window=[]
  if label=='运行详情不属于本单':a.old['issueId']=uid(800)
  if label=='批准使用旧缓存':a.window=[a.old]
  d.discover()
  if label=='批准使用旧缓存':a.window=a.timeline
  try:d.confirm(plan['external'],plan);passed=True
  except ValueError:passed=False
  a.paths.append('split')
  with patch.object(R.urllib.request,'build_opener',return_value=a):
   try:R.verify(path,candidate,sha(raw),digest(p['backend']));checked=True
   except ValueError:checked=False
  want=label in ('仅有有效成功','不相关的新失败','同单同人后续旁观运行，非重试')
  assert (passed,checked)==(want,want),(label,passed,checked)
  rows.append(dict(case=label,baseline270=[inline,independent],expected=want,online=passed,reconcile=checked,issueHistoryRequested=any(z.endswith('/runs') for z in a.paths),
                   companyListReturned=len(d.runs),timelineNewest=a.timeline[0]['status']))
 write(out/'历史窗口.json',rows)

class Sim:
 """确定性外部运输夹具。没有调用模型或 Paperclip。"""
 conditional=True
 name='offline';target='loopback-disabled';summary='fixtures'
 def __init__(self,policy):
  self.policy=policy;self.offline=False;self.lost_create=True;self.lost_assignment=True
  self.orders={};self.work={};self.sent=Counter();self.posts=Counter()
  self.avail=set(policy['actors']);self.times=0;self.stop_allowed=False;self.hook=None;self.hidden=False
 def discover(self):
  if self.offline:raise ConnectionError('offline')
  return self.avail
 def events(self,cursor):
  # no event ever arrives, real state is read through inspect
  return cursor
 def explain(self,err):return type(err).__name__
 def check_guard(self,x):
  if x['job']['inputs']:
   for r in x['guard']['parents'].values():
    ev=r['external']
    if self.work[ev['key']]['run']!=ev['run']:raise ValueError('changed under lock')
 def create(self,x):
  self.check_guard(x)
  x["beforeSend"]()
  k=x['key'];self.posts[k]+=1
  if k not in self.orders:self.orders[k]=uid(2000+len(self.orders))
  if self.lost_create:self.lost_create=False;raise TimeoutError()
  return self.orders[k]
 def assign(self,x):
  self.check_guard(x)
  x["beforeSend"]()
  self.sent[x['key']]+=1
  self.work[x['key']]=dict(issue=x['issue'],assigned=True,phase='已分配')
  if self.lost_assignment:self.lost_assignment=False;raise TimeoutError()
 def inspect(self,x):
  return deepcopy(self.work.get(x['key'],dict(issue=x['issue'],assigned=False,phase='等待')))
 def cancel(self,x):return self.stop_allowed
 def confirm(self,ev,result):
  if self.offline or self.hidden:raise ConnectionError()
  if self.hook:
   hook=self.hook;self.hook=None;hook()
  if self.work[ev['key']].get('run')!=ev['run']:raise ValueError('changed')
 def finished(self,x,files):
  self.times+=1;i=3000+self.times
  o=observation(x,files,self.policy['actors'][x['route']],i)
  o['receipt']=uid(4000+self.times);o['issue']=o['delivery']['issue']=x['issue']
  self.work[x['key']]=o
  return o

def exercise(tmp):
 roles=dict(tech='GPT',api='Kimi',qa='GLM',doc='Docs')
 tasks=[task(k,[rule(k,'version',decision='interface')],{'api':['tech'],'qa':['api']}.get(k,[])) for k in ('tech','api','qa')]
 tasks.append(task('doc',[rule('doc','title',equals='操作指南')]))
 s=project(tasks,[dec('interface','v1','tech')],'合理分工，禁止为了消耗额度而派活。按确认版本交付接口，文档仅介绍操作。')
 path=tmp/'fixture.json';conn=tmp/'sim.json'
 write(path,dict(schema=1,key='study',project=s));write(conn,config(s))
 sim=Sim(Driver(conn).policy)
 log=[]
 def connect():
  nonlocal app,b
  app=acp.Studio(tmp/'data',profile=path);b=Bridge(app,sim)
 def close():b.shutdown();app.slots.close();app.pool.shutdown()
 def state():return b.read()
 def t(k):return E.task_of(state(),k)
 def rem(k):return t(k)['remote']
 def op(action,**kw):return app.command(dict(action=action,rev=state()['rev'],project=b.pid,**kw))
 def record(kind,**kw):
  p=state();log.append(dict(fact=kind,rev=p['rev'],version=p['version'],states={v['id']:v['state'] for v in p['tasks']},**kw))
 def auth():
  if E.C.pending(state()):op('freeze',**criteria(state()))
  b.tick()
  op('authorizeBackend',approved=True,ticket=X.pin(state()))
 def until(fn):
  for _ in range(12):
   if fn():return
   b.tick()
  raise AssertionError((b.error,log[-1] if log else ''))
 def assigned(k):return (t(k).get('remote') or {}).get('dispatched')
 def approve(k):op('approve',id=k,seal=t(k)['seal'])
 def finish(k,vals):
  x=rem(k)
  ob=sim.finished(x,{k+'/data.json':encode(vals)})
  b.tick()
  assert t(k)['state']=='SUBMITTED',b.error
  return x,ob
 def replay(k,x,ob):return reject(lambda:b.write(lambda p:X.observe(p,E.task_of(p,k),x['key'],ob)))
 def change(patch,why):
  r=op('preview',patch=patch)
  op('apply',patch=patch,approved=True,scopeConfirmed=True,reason=why,ticket=r['ticket'])
  return r
 app=b=None
 connect()
 try:
  auth();
  initial=deepcopy(state()['decisions'])
  initial_origin=state()['origin'];policy_before=digest(state()['backend'])
  b.tick();b.tick()
  assert b.error and len(sim.orders)==2
  close();connect();b.tick()
  assert not b.authority and not sim.sent
  record('建单响应丢失，重开后不自动授权')
  auth()
  until(lambda:assigned('doc') and assigned('tech'))
  assert len(sim.orders)==2 and len(sim.sent)==2 and max(sim.sent.values())==1 and max(sim.posts.values())==2
  record('同键建单重试，派发响应丢失未二次请求')
  xd,od=finish('doc',dict(title='操作指南'));approve('doc')
  keep=t('doc')['seal']
  assert not t('api').get('remote')
  xt,ot=finish('tech',dict(version='v1'))
  sim.offline=True
  reject(lambda:approve('tech'));assert not t('api').get('remote')
  sim.offline=False
  # Deterministically interleave an actual local pause between remote confirmation and local commit.
  sim.hook=lambda:op('pause')
  reject(lambda:approve('tech'))
  assert state()['phase']=='paused' and t('tech')['state']=='SUBMITTED'
  record('断线拒批，其后批准读写间发生暂停也拒批')
  op('resume');auth();approve('tech')
  sim.hidden=True
  b.tick()
  assert not t('api').get('remote') and b.error
  sim.hidden=False
  until(lambda:assigned('api'))
  old=rem('api')
  sim.work[old['key']].update(chain=[uid(6001)],running=True,run=uid(6001),phase='执行中')
  b.tick()
  record('v1 契约已放行，接口执行中，测试未开工，文档已核对')
  sim.offline=True
  oldResult=sim.finished(old,{'api/data.json':encode(dict(version='v1',log='raw'))})
  reject(b.tick,ConnectionError)
  r=change(dict(decision=dec('interface','v2','tech')),'用户改成接口 v2')
  assert r['preserved']['doc']['seal']==keep and not r['preserved']['doc']['inputs']
  assert r['keep']==['doc'] and set(r['rerun'])=={'tech','api','qa'}
  assert t('doc')['seal']==keep and not t('tech')['result']
  assert reject(lambda:E.claim(state(),t('api')))
  assert reject(lambda:E.grant(state(),'api'))
  replay('api',old,oldResult);replay('tech',xt,ot)
  reject(lambda:op('retry',id='api',stopped=True,stopEvidence='自报停止'))
  record('断线时远端交回旧结果，变更后拒绝两份旧回执，未确认停机禁止重派',rerun=r['rerun'],keep=r['keep'])
  sim.offline=False;b.tick()
  assert not t('api')['stop'].get('cancelled')
  sim.stop_allowed=True;b.tick()
  reject(lambda:op('retry',id='api',stopped=True))
  op('retry',id='api',stopped=True,stopEvidence='夹具确认旧进程退出且撤权')
  reject(lambda:op('preview',patch=dict(decision=dict(id='log',value='omit',readers=[]))))
  edits=[dict(id=k,addChecks=[rule(k,'log',equals='omit')]) for k in ('api','qa')]
  change(dict(decision=dict(dec('log','rawLog','api'),kind='forbidKey',scopeReason='接口和测试生成记录，不适用于规范和操作文档'),edits=edits),'用户新增禁令，禁止输出原始日志，测试范围由负责人给定')
  record('无责任对象的禁令需补范围，同时检查声明字段和全部 JSON 键')
  auth();baseline_before=digest(state()['baseline']);until(lambda:assigned('tech'))
  finish('tech',dict(version='v2'));approve('tech')
  until(lambda:assigned('api'))
  replay('api',old,oldResult)
  x=rem('api')
  sim.work[x['key']].update(phase='失败',run=uid(6002),chain=[uid(6002)],failed=True)
  b.tick()
  assert not t('api')['result'] and not t('qa').get('remote')
  # New platform run, same grant. Simulate a late notification after success by repeating the old receipt.
  x2,o2=finish('api',dict(version='v2',log='omit'))
  replay('api',x2,o2);replay('api',old,oldResult)
  approve('api');until(lambda:assigned('qa'))
  record('接口同轮平台重试，提交后重复和乱序旧回执拒收')
  xq,oq=finish('qa',dict(version='v2',log='omit'))
  sim.hidden=True;reject(lambda:approve('qa'))
  assert not state()['candidate']
  sim.hidden=False
  oldDoc=sim.work[xd['key']]['run']
  sim.work[xd['key']]['run']=uid(8989)
  reject(lambda:approve('qa'))
  assert not state()['candidate']
  sim.work[xd['key']]['run']=oldDoc
  approve('qa')
  p=state();assert p['candidate'] and p['phase']=='review' and t('doc')['seal']==keep
  raw=op('download',candidate=p['candidate'])
  # Deliver only artificial, isolated evidence.
  (out/'模拟候选.zip').write_bytes(raw)
  pins=dict(origin=initial_origin,baseline=baseline_before,policy=policy_before,candidate=p['candidate'],
            docSeal=keep,oldGrant=old['key'],roles=roles)
  audit.verify_bytes(raw,sha(raw),origin=s['origin'],baseline=pins['baseline'],machine=True,backend=pins['policy'])
  assert not supervise.check(app.store.path,b.pid)['issues']
  import maintenance
  backup=tmp/'backup.sqlite'
  report=maintenance.backup(app.store.path,backup)
  restored=E.Store(backup).read(b.pid)
  assert restored['candidate']==sha(bundle(restored,None))==p['candidate']
  write(out/'恢复.json',dict(report,identical=True))
  assert len(p['changes'])==2 and p['total']==6
  assert all(v==1 for v in sim.sent.values())
  record('已复核技术候选，未签收',turns={i:t(i)['turn'] for i in roles},history=[v['reason'] for v in p['changes']])
  write(out/'阶段记录.json',dict(pins=pins,initial=initial,patches=[v['patch'] for v in p['changes']],trace=log,createCalls=sum(sim.posts.values()),distinctOrders=len(sim.orders),assignCalls=sum(sim.sent.values())))
 finally:close()

def boundaries(tmp):
 from adapters.studio import evidence
 records=[]
 for test in ('create_race','send_race','stale_release','failed_replay','signal','superseded'):
  folder=tmp/test;folder.mkdir()
  s=project([task('a',[rule('a','version',equals='v1')])],[])
  path=folder/'spec.json';cfg=folder/'config.json'
  write(path,dict(schema=1,key='study',project=s));write(cfg,config(s))
  app=acp.Studio(folder/'data',profile=path)
  sim=Sim(Driver(cfg).policy);sim.lost_assignment=sim.lost_create=False
  b=Bridge(app,sim)
  def op(name,**kw):return app.command(dict(action=name,rev=b.read()['rev'],project=b.pid,**kw))
  def t():return b.read()['tasks'][0]
  try:
   b.tick();op('freeze',**criteria(b.read()));b.tick()
   op('authorizeBackend',approved=True,ticket=X.pin(b.read()))
   b.tick()
   k=t()['remote']['key']
   if test=='create_race':
    def create(x):
     x['beforeSend']()
     sim.orders[x['key']]=uid(777)
     op('pause');raise TimeoutError()
    sim.create=create
    b.tick()
    assert sim.orders and not t()['stop']['external']['issue']
    sim.cancel=Driver(cfg).cancel
    b.tick()
    assert not t()['stop'].get('cancelled') and not sim.sent
    assert b.error and t()['stop']['external']['creating']
    sim.read=lambda row:None if row['issue']==uid(777) else (_ for _ in ()).throw(ValueError('wrong issue'))
    reject(lambda:op('locateIssue',id='a',issue=uid(888),approved=True))
    op('locateIssue',id='a',issue=uid(777),approved=True)
    sim.cancel=lambda x:x['issue']==uid(777)
    b.tick()
    assert t()['stop']['cancelled'] and not sim.sent
    records.append(dict(case=test,remoteOrderExists=True,initialIssueUnknown=True,prematureCancel=False,recovered=True,wakeSent=False))
    continue
   b.tick()
   if test=='send_race':
    send=sim.assign
    def assign(x):
     assert t()['remote']['sent']
     send(x);op('pause')
    sim.assign=assign
    b.tick()
    x=t()['stop']['external']
    assert sim.sent[k]==1 and not t().get('remote')
    ob=sim.finished(x,{'a/data.json':encode(dict(version='v1'))})
    reject(lambda:b.write(lambda p:X.observe(p,p['tasks'][0],k,ob)))
    assert not t()['stop'].get('cancelled')
    sim.stop_allowed=True;b.tick()
    assert t()['stop']['cancelled'] and not t().get('remote')
    records.append(dict(case=test,assignmentAfterPause=True,lateReceiptBlocked=True,compensated=True))
    continue
   b.tick();b.tick()
   x=t()['remote']
   if test=='signal':
    facts=evidence(b.read(),t(),E.now())
    assert not facts['claimed'] and facts['assigned'] and not x['run'] and facts['heartbeat']=='none'
    records.append(dict(case=test,assignedWithoutPickupCountedAsClaimed=False,heartbeat=facts['heartbeat']))
    continue
   original=sim.finished(x,{'a/data.json':encode(dict(version='v1'))})
   if test=='failed_replay':
    sim.work[k]=dict(issue=x['issue'],assigned=True,phase='执行失败',run=uid(9001),chain=[uid(9001)],failed=True)
    b.tick()
    assert not t()['result']
    sim.work[k]=original
   b.tick()
   if test=='failed_replay':
    assert b.error and not t()['result'] and not b.read()['candidate']
    records.append(dict(case=test,candidate=False,oldSuccessBlocked=True))
    continue
   if test=='superseded':
    # Simulated platform changes after successful confirmation but before the local commit.
    previous=sim.confirm
    def change_after_check(ev,result):
     previous(ev,result)
     sim.work[k].update(run=uid(9011),success=False)
    sim.confirm=change_after_check
    reject(lambda:op('approve',id='a',seal=t()['seal']))
    assert not b.read()['candidate']
    records.append(dict(case=test,candidate=False))
    continue
   op('approve',id='a',seal=t()['seal'])
   assert b.read()['candidate']
   if test=='stale_release':
    sim.offline=True
    h=b.read()['candidate']
    assert op('download',candidate=h)
    reject(lambda:op('accept',candidate=h,tried=True,positive='离线试验正例',negative='离线试验反例'))
    assert b.read()['phase']=='review'
    sim.offline=False
    op('accept',candidate=h,tried=True,positive='恢复复核正例',negative='恢复复核反例')
    assert b.read()['phase']=='recorded' and not b.read()['review']['publicationAuthorized']
   records.append(dict(case=test,offlineDenied=True,candidate=True,stage=b.read()['phase']))
  finally:b.shutdown();app.slots.close();app.pool.shutdown()
 write(out/'事务边界.json',records)

def impact():
 rows=[]
 for declared in (False,True):
  tasks=[task(k,[rule(k,'status',equals='ok')],['a'] if k=='c' and declared else []) for k in 'abc']
  s=project(tasks,[])
  p=E.plan(dict(s,mode='custom'));E.C.freeze(p,criteria(p),E.now())
  for t in p['tasks']:
   job=E.claim(p,t)
   obj=dict(status='ok')
   if t['id']=='c':obj.update(source='a/data.json',rawLog='present')
   E.receive(p,t,job,{t['id']+'/data.json':encode(obj)},'fixture')
   E.approve(p,t,t['seal'])
  q,r=E.changes.preview(p,dict(decision=dec('logging','omit','a')),E.now())
  assert ('c' in r['keep'])!=declared and 'b' in r['keep']
  assert bool(r['references'])!=declared
  rows.append(dict(references=r['references'],declared=declared,source='a/data.json',ban='omit',keep=r['keep'],rerun=r['rerun']))
 write(out/'依赖.json',rows)

def benchmark():
 # An independent exhaustive reference for one or two slots, including aliases and priority ties.
 from itertools import combinations
 rng=random.Random(270)
 checked=0
 for trial in range(100):
  n=rng.randrange(1,9);m=rng.randrange(1,9)
  ts=[dict(id='t'+str(i),owner=str(rng.randrange(4)),resource=str(rng.randrange(5)),turn=0,deps=[]) for i in range(n)]
  pool=dict(tasks={t['id']:dict(priority=rng.randrange(10),skills=['s'],allow=['r'+str(i) for i in range(m)]) for t in ts},
            routes=[dict(id='r'+str(j),model='ref',lane=str(rng.randrange(5)),skills={'s':rng.randrange(1,6)}) for j in range(m)])
  free=rng.randrange(1,4)
  live={r['id'] for r in pool['routes'] if rng.random()>.12}
  gates={t['id']:('blocked' if rng.random()<.18 else '') for t in ts}
  pairs=[(t,r) for t in ts for r in pool['routes'] if not gates[t['id']] and r['id'] in live]
  choices=[()] + [(p,) for p in pairs]
  if free>1:
   choices.extend(((a,b),(c,d)) for (a,b),(c,d) in combinations(pairs,2)
                  if a['owner']!=c['owner'] and a['resource']!=c['resource'] and b['lane']!=d['lane'])
  def score(group):
   return len(group),sum(pool['tasks'][t['id']]['priority'] for t,r in group),sum(r['skills']['s'] for t,r in group)
  ref=max(choices,key=score)
  picks=D.select({'tasks':ts},pool,live,free,set(),gates)['picks']
  assert [(t['id'],r['id']) for t,r in ref]==[(p['task'],p['route']) for p in picks]
  checked+=1
 records=[]
 for n,m in [(1,1),(4,4),(8,8),(8,32)]:
  ts=[dict(id='t'+str(i),owner='o'+str(i),resource='g'+str(i),turn=0,deps=[]) for i in range(n)]
  rs=[dict(id='r'+str(i),lane='l'+str(i),model='ref',skills={'s':5}) for i in range(m)]
  live=[r['id'] for r in rs]
  pool=dict(routes=rs,tasks={t['id']:dict(skills=['s'],allow=live) for t in ts})
  def run():return D.select({'tasks':ts},pool,live,8,set(),{t['id']:'' for t in ts})['picks']
  assert len(run())==min(n,2)
  vals=[]
  for j in range(31):
   start=time.perf_counter_ns();run();vals.append((time.perf_counter_ns()-start)/1e6)
  records.append(dict(tasks=n,routes=m,options=n*m,pairs=n*m*(n*m-1)//2,selected=len(run()),samples=len(vals),
               median_ms=round(statistics.median(vals),4),p95_nearest_rank_ms=round(sorted(vals)[29],4)))
 write(out/'基准.json',dict(referenceCases=checked,seed=270,dense=records))
if __name__=='__main__':
 with tempfile.TemporaryDirectory() as temp:
  tmp=Path(temp)
  history(semantic(),tmp)
  exercise(tmp)
  boundaries(tmp)
  impact()
  benchmark()
 print('离线复验完成。断言已按 2.8.3 放行规则核对。')
