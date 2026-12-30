"""不导入 ACP，只检验本审查固定样例。可信输入为预留原文、既定业务期望与隔离阶段记录。"""
import hashlib,json,sys,io,zipfile
from pathlib import Path
def need(ok,reason):
 if not ok:raise ValueError(reason)
def unique(items):
 need(len(items)==len(dict(items)),'重复字段')
 return dict(items)
def load(data):return json.loads(data,object_pairs_hook=unique)
def sha(data):return hashlib.sha256(data).hexdigest()
def token(j):return sha(json.dumps(j,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode())
def verify(raw,record):
 pins=record['pins']
 need(sha(raw)==pins['candidate'],'候选发生变化')
 with zipfile.ZipFile(io.BytesIO(raw)) as z:
  need(len(z.infolist())==len(set(z.namelist())) and sum(i.file_size for i in z.infolist())<1000000,'文件范围')
  data={n:z.read(n) for n in z.namelist()}
 return check(data,record)
def check(data,record):
 pins=record['pins']
 source='合理分工，禁止为了消耗额度而派活。按确认版本交付接口，文档仅介绍操作。'
 goal={'tech':{'version':'v2'},'api':{'version':'v2','log':'omit'},'qa':{'version':'v2','log':'omit'},'doc':{'title':'操作指南'}}
 deps={'tech':[],'api':['tech'],'qa':['api'],'doc':[]}
 turns={'tech':2,'doc':1,'api':2,'qa':1}
 plan=load(data['_acp/plan.json'])
 need(pins['origin']==plan['origin']==source and plan['assurance']=='strict','原文')
 need(token(plan['baseline'])==pins['baseline'] and token(plan['backend'])==pins['policy'],'开工依据')
 need(record['initial']['interface']['value']=='v1' and [(p['decision']['id'],p['decision']['value']) for p in record['patches']]==[('interface','v2'),('log','rawLog')],'历史')
 ds=plan['decisions']
 need(ds['interface']['value']=='v2' and ds['interface']['version']==2 and ds['log']['value']=='rawLog' and ds['log']['kind']=='forbidKey' and ds['interface']['history']==[record['initial']['interface']],'当前决定')
 need(ds['interface']['readers']==['tech'] and ds['log']['readers']==['api'],'范围')
 tasks={t['id']:t for t in plan['tasks']}
 need(len(plan['tasks'])==4 and tasks.keys()==goal.keys(),'任务集合')
 hashes={};runs=set();issues=set();comments=set()
 for k,expected in goal.items():
  path=k+'/data.json';r=load(data['_acp/'+k+'.json']);t=tasks[k]
  need(t['deps']==deps[k] and r['turn']==t['turn']==turns[k],'轮次或依赖')
  actual=load(data[path])
  need(actual==expected,'制品语义 '+k) # exact keys, including prohibition on extra raw logs
  need(r['paths']=={path:sha(data[path])} and r['hash']==token(r['paths']),'文件')
  need(r['inputs']=={d:hashes[d] for d in deps[k]},'输入')
  hashes[k]=r['hash']
  files={path:data[path].decode()}
  need(t['seal']==token(dict(r,files=files)),'封存')
  if k=='doc':need(t['seal']==pins['docSeal'],'文档被替换')
  need(r['task']==k and r['project']==plan['id'] and r['spec']==plan['baseline']['specs'][k],'任务依据')
  applicable={i:ds[i] for i in ([] if k=='doc' else ['interface'] if k=='tech' else ['interface','log'])}
  need(r['context']==token([plan['id'],plan['version'],k,applicable]),'约定')
  ev=r['external'];g=ev['grant']
  need(ev['key']==token(g) and ev['key']!=pins['oldGrant'] and g['task']==k and g['turn']==turns[k],'失效授权')
  need(g['context']==r['context'] and g['inputs']==r['inputs'] and g['spec']==r['spec'] and g['backend']==pins['policy'],'授权依据')
  need(g['route']==k and ev['actor']==plan['backend']['actors'][k] and ev['output']==token(files),'路由')
  need(ev['binding']==token({k:v for k,v in ev.items() if k!='binding'}),'运行封存')
  runs.add(ev['run']);issues.add(ev['issue']);comments.add(ev['receipt'])
 need(len(runs)==len(issues)==len(comments)==4,'重复证据')
 need(set(data)=={'_acp/plan.json','_acp/manifest.json'}|{k+'/data.json' for k in goal}|{'_acp/'+k+'.json' for k in goal},'未批准文件')
 need(load(data['_acp/manifest.json'])=={n:sha(v) for n,v in data.items() if n!='_acp/manifest.json'},'内容清单')
 need(record['assignCalls']==record['distinctOrders']==6,'派发记录')
 return dict(scope='offline_fixture_only',verified=True,files=4,edges=2,turns=turns,uniqueRuns=4,production=False)
if __name__=='__main__':
 folder=Path(sys.argv[1])
 raw=(folder/'模拟候选.zip').read_bytes()
 rec=load((folder/'阶段记录.json').read_bytes())
 report=verify(raw,rec)
 # Recompute the manifest after substituting the business output. Check the rejection reason.
 with zipfile.ZipFile(io.BytesIO(raw)) as z:original={n:z.read(n) for n in z.namelist()}
 neg=[]
 for payload in ({'version':'v1','log':'omit'},{'version':'v2','log':'omit','rawLog':'exposed'}):
  data=dict(original);data['api/data.json']=json.dumps(payload).encode()
  data['_acp/manifest.json']=json.dumps({n:sha(v) for n,v in data.items() if n!='_acp/manifest.json'}).encode()
  try:check(data,rec)
  except ValueError as e:
   need(str(e)=='制品语义 api','错误检测层');neg.append(str(e))
  else:raise AssertionError('未检出错误')
 print(json.dumps(dict(report,rejected=neg),ensure_ascii=False,indent=2))
