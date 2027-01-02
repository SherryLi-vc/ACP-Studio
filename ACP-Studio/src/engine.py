"""Project-scoped state transitions. Only the service owns the SQLite connection."""
import json, re, secrets, sqlite3, time
from contextlib import contextmanager
from . import policy as P, changes, workspace as W, archive, contract as C
from .atm_dag import inspect_dag
from .atm_delivery_gap import classify
from .build import need,digest,sha,encode,validate_result,manifest,bundle,spec,clean_path

def now(): return time.time_ns()//1000000
def key(): return secrets.token_urlsafe(24)
def line(s,limit=120):
    need(type(s) is str and 0<len(s.strip())<=limit and '\x00' not in s,'请补全必填内容并检查长度')
    return s.strip()
def task_of(p,tid):
    found=next((t for t in p['tasks'] if t['id']==tid),None)
    need(found,'任务不存在')
    return found
def dag(p):
    return inspect_dag(p['id'],[dict(project_id=p['id'],task_id=t['id'],deps=t['deps'],state=t['state']) for t in p['tasks']])
def history(p,text,src='lead',dst='audit',typ='message',ref=''):
    p['seq']+=1
    p['events'].append(dict(id=p['id']+'-'+str(p['seq']),at=now(),text=text,src=src,dst=dst,type=typ,
                            ref=ref or 'V'+str(p['version'])))
    p['events']=p['events'][-80:]
def reference(p,t):return 'V%d-%s-%d'%(p['version'],t['id'],t['turn'])

def plan(b,starter=None,template=False):
    pid='p'+secrets.token_hex(6)
    mode=b.get('mode')
    need(mode in ('quick','custom'),'未知项目类型')
    p=dict(id=pid,name=line(b.get('name'),32),goal=line(b.get('goal'),600),mode=mode,version=1,phase='active',
           schema=2,issues=[],openings=[],changes=[],decisions={},requests=[],starts=[],control=0,
           verifier=b.get('verifier',''),parallel=b.get('parallel',8),tasks=[],events=[],seq=0,created=now(),candidate='',review=None,rev=0,grants={},total=0,runner="")
    if template:
        p['siteLocale']='en' if b.get('siteLocale')=='en' else 'zh-CN'
    if mode=='quick':
        need(starter is not None,'未提供内置模板')
        rows=starter.plan(p,b,line,need)
    else:
        p.update(accept=line(b.get('accept'),360),avoid=line(b.get('avoid'),360))
        rows=b.get('tasks')
    need(isinstance(rows,list) and 1<=len(rows)<=8,'每个项目设 1 至 8 个分工')
    for row in rows:
        name=line(row.get('name'),16)
        tid=line(row.get('id'),24)
        need(re.fullmatch('[a-z][a-z0-9_-]*',tid) and tid not in ('lead','audit','review','_acp','plan','manifest'),'任务标识请用小写英文开头')
        scope=clean_path(row.get('scope',tid))
        need('/' not in scope and not scope.startswith('_') and scope.isascii(),'每个分工使用一个独立英文目录')
        need(not any(t['scope'].casefold()==scope.casefold() or t['name']==name for t in p['tasks']),'成员名称或目录重复')
        need(name not in ('主控','监督','验收'),'请给开发席使用独立名称')
        need(all(t['task']!=row.get('task','').strip() for t in p['tasks']),'分工重复，请区分任务目标')
        p['tasks'].append(dict(id=tid,owner=C.actor(row.get('assignee',tid)),name=name,scope=scope,task=line(row.get('task'),100),deps=row.get('deps',[]),
                               resource=row.get('resource',tid),checks=row.get('checks',[]),probe=row.get('probe',False),
                               proof=None,stop=None,state='READY',turn=0,result=None,lease=None,reason='',attempts=0,seal='',receipt='',previous='',failures=0,process=None))
        for key_name in ('requiredFiles','inspectionReason','targets'):
            if key_name in row:p['tasks'][-1][key_name]=row[key_name]
    dag(p)
    need(type(b.get('prepare',False)) is bool,'任务书开关不正确')
    if mode=='custom' and not template:C.start(p,b)
    need(type(p['parallel']) is int and 1<=p['parallel']<=8,'并发上限无效')
    need(type(b.get('decisions',[])) is list,'约定应为列表')
    for d in b.get('decisions',[]):
        need(d['id'] not in p['decisions'],'约定编号重复')
        P.decision(p,d,p['created'])
    P.validate(p)
    need(not any(t['probe'] for t in p['tasks']) or (type(p['verifier']) is str and re.fullmatch('[0-9a-f]{64}',p['verifier'])),'请在启动时授权外部验收程序')
    p['cap']=len(p['tasks'])*3
    history(p,'请先逐项核对开工任务书。' if p.get('preparing') else '目标已登记。'+('由本机程序生成可离线打开的清单。' if mode=='quick' else '等待已登记的开发席领取。'))
    return p

def revoke(t):
    t['lease']=None
    if t['state'] in ('CLAIMED','RUNNING'):t['state']='READY'
def current(p,t,version,epoch,turn):
    return p['version']==version and p.get('epoch',0)==epoch and t['turn']==turn and p['phase']=='active'
def mirror(p,t):
    pending=P.open_issues(p,t)
    if pending:
        t['fix']=pending[-1].copy()
        t['previous']=pending[-1]['previous']
    else:
        t.pop('fix',None)
        t['previous']=''

def stop(p,t):
    pending=t.pop('remote',None)
    if pending:
        t['stop']=dict(turn=t['turn'],owner=t['owner'],resource=P.resource(t),version=p['version'],
                       process=None,at=now(),external=pending,needsEvidence=True)
    if t['lease']:
        t['stop']=dict(turn=t['turn'],owner=t['owner'],resource=P.resource(t),version=p['version'],
                       process=t['process'],at=now())
        if t['lease'].get('dispatch'):t['stop']['dispatch']=t['lease']['dispatch']
        revoke(t)
    if t.get('stop'):
        t.update(state='BLOCKED',reason='旧轮已撤销，等主控确认进程退出或撤销写权限')

def reset(p,t,why):
    stop(p,t)
    t.pop('observation',None)
    t.pop('direction',None)
    if t.get('stop'):t['stop']['needsEvidence']=True
    t.pop('reviews',None)
    t.pop('release',None)
    t.update(lease=None,state='BLOCKED' if t.get('stop') else 'READY',result=None,seal='',receipt='',
             reason=t['reason'] if t.get('stop') else why,process=None,proof=None)
    for f in P.open_issues(p,t):
        f['state']='OPEN'
        f.pop('new',None)
    mirror(p,t)

def reopen(p):
    p.update(candidate='',phase='active',review=None,downloaded='',epoch=p.get('epoch',0)+1)

def invalidate(p,tid,why):
    t=task_of(p,tid)
    p['issues'].append(dict(id=reference(p,t),task=tid,state='OPEN',at=now(),reason=why,
                            previous=t['result']['hash'],fromTurn=t['turn'],version=p['version']))
    p['openings'].append(p['issues'][-1].copy())
    affected=P.descendants(p,[tid])
    for t in p['tasks']:
        if t['id'] in affected:
            reset(p,t,why if t['id']==tid else '所依赖的成果在返修，请等新版。')
    reopen(p)
    p['changes'].append(dict(at=now(),tasks=sorted(affected),reason=why,version=p['version']))
    history(p,'退回原席。'+why,'audit',tid,'handoff',reference(p,task_of(p,tid)))

def allowed(p):
    ready=dag(p)['ready']
    return {t['id']:P.gate(p,t,ready) for t in p['tasks']}

def remaining(p,t):
    return max(0,min(p['cap']-p['total'],3-t['attempts']))
def expire(p):
    for t in p['tasks']:
        if t['lease'] and t['lease']['until']<=now():
            stop(p,t)
            p['control']=p['rev']+1
            t['state']='BLOCKED'
            t['reason']='租约已到期，须确认旧进程停止后再开放领取。'
            history(p,t['name']+'的租约已到期，已阻止旧轮次提交。','audit','lead')
def grant(p,tid):
    need(not p.get('backend'),'外部项目不发放本机接入卡')
    need(not p.get('preparing'),'请先确认开工任务书')
    need(p['mode']=='custom' and not p.get('runner') and p['phase']=='active','当前无法绑定开发席')
    t=task_of(p,tid)
    need(C.confirmed(p,t),'请先确认本任务验收条件')
    need(not t['lease'] and t['state']=='READY','请先处理进行中的任务')
    need(remaining(p,t)>0,'已达执行上限，请主控复盘')
    secret=key()
    p['grants'][tid]=digest(secret)
    history(p,t['name']+'席已生成本机接入卡，旧卡失效。')
    return dict(project=p['id'],seat=tid,grant=secret,version=p['version'])

def authorized(p,b):
    tid=b.get('seat')
    need(p['mode']=='custom' and b.get('project')==p['id'] and b.get('version')==p['version'] and
         secrets.compare_digest(p['grants'].get(tid,''),digest(b.get('grant'))),'接入卡失效或不属于本项目')
    return task_of(p,tid)
def active(p):
    need(p['phase']=='active','项目当前不允许执行，请刷新状态')
def claim(p,t):
    need(not p.get('backend'),'外部项目禁止本机领取')
    return open_attempt(p,t,False)

def open_attempt(p,t,external):
    need(bool(p.get('backend'))==external,'执行归属不一致')
    active(p)
    denial=allowed(p)[t['id']]
    need(not denial,denial)
    t['process']=None
    t.pop('submittedModel',None)
    t['proof']=None
    need(remaining(p,t)>0,'达到执行次数上限，请人工复盘')
    t['turn']+=1;t['attempts']+=1;p['total']+=1
    inputs={d:task_of(p,d)['result']['hash'] for d in t['deps']}
    token=None if external else key()
    basis=dict(at=0,spec=spec(p,t),inputs=inputs,context=P.context(p,t),adoption={})
    if external:t['remote']=basis
    else:t['lease']=dict(basis,token=digest(token),until=now()+900000)
    t['state']='CLAIMED'
    for f in P.open_issues(p,t):f.update(state='CLAIMED',turn=t['turn'])
    mirror(p,t)
    ref=reference(p,t)
    if not external:history(p,t['task'],'lead',t['id'],'dispatch',ref)
    # The committed input digests, not the dependency list alone, prove this allocation.
    for d,h in inputs.items():
        upstream=task_of(p,d)
        need(upstream['state']=='ACCEPTED' and h==upstream['result']['hash'],'前置成果未核准')
        if not external:history(p,'把已核对的「'+upstream['task']+'」成果交给'+t['name']+'，用于「'+t['task']+'」。',d,t['id'],'handoff',ref)
    job=dict(project=p['id'],version=p['version'],id=t['id'],turn=t['turn'],token=token,name=t['name'],projectName=p['name'],
                goal=p['goal'],accept=p['accept'],avoid=p['avoid'],task=t['task'],scope=t['scope'],
                feedback=' / '.join([f['reason'] for f in P.open_issues(p,t)]) or t['reason'],
                checks=t['checks'],probe=t['probe'],resource=P.resource(t),**P.snapshot(p,t),inputs={d:task_of(p,d)['result']['files'] for d in inputs},digests=inputs)
    if 'siteLocale' in p:job['siteLocale']=p['siteLocale']
    if p.get('protocol')==4:job['outputs']=t['criteria']['outputs']
    if p.get('assurance'):job.update(assignee=t['owner'],criteria=t['criteria'],assurance=p['assurance'],prior=p.get('prior'))
    job.update(thread=W.child(p,t),parent=W.root(p),assets=t.get('assets',[]),spec=basis['spec'])
    need(len(encode({k:v for k,v in job.items() if k not in ('token','inputs')}))<=W.MAX_TEXT,'必需约定超过任务卡上限，请拆分职责')
    return job
def lease(p,t,b):
    active(p)
    x=t['lease']
    need(x and x['until']>now() and b.get('turn')==t['turn'] and b.get('version')==p['version'] and
         secrets.compare_digest(x['token'],digest(b.get('token'))) and x['spec']==spec(p,t) and x['context']==P.context(p,t),'执行代次、版本或租约已失效')
    need(all(task_of(p,d)['state']=='ACCEPTED' and task_of(p,d)['result']['hash']==h
             for d,h in x['inputs'].items()),'依赖版本变化')
    return x
def public_labels(values):
    # Optional worker display metadata only. Never participates in authorization.
    if type(values) is not list or len(values)>8:return []
    return list(dict.fromkeys(v for v in values if type(v) is str and
                              re.fullmatch(r'[\w][\w +.-]{0,31}',v) and '..' not in v
                              and not re.search(r'(?i)bearer |sk-[\w-]{10,}|private key|gh[pousr]_|github_pat_',v)))

def pulse(p,t,b):
    x=lease(p,t,b)
    if not x['at']:x['started']=now()
    # Presentation only. Each pulse supersedes the last, including missing metadata.
    model=b.get('model')
    for field in ('skills','mcp'):
        x.pop(field,None)
        labels=public_labels(b.get(field))
        if labels:x[field]=labels
    x.update(at=now(),until=now()+900000,model=model if type(model) is str and 0<len(model)<=64 else '')
    t['state']='RUNNING'

def adopt(p,t,b):
    x=lease(p,t,b)
    need(b.get('context')==x['context'] and P.decisions(p,t),'约定版本已变化或没有待采纳约定')
    if not x['adoption']:
        x['adoption']=dict(context=x['context'],turn=t['turn'],at=now())
        history(p,t['name']+'已确认当前约定版本，效果待验。',t['id'],'lead','message',reference(p,t))
    return x['adoption']

def receive(p,t,b,files,test,observed=False,starter=None):
    x=lease(p,t,b)
    return record_delivery(p,t,b,files,test,x,observed,starter)

def record_delivery(p,t,b,files,test,x,observed=False,starter=None,evidence=None):
    need(bool(p.get('backend'))==bool(evidence),'交付来源不匹配')
    h=validate_result(p,t,files,starter)
    need(not P.decisions(p,t) or x['adoption'].get('context')==x['context'],'请先明确采纳任务卡上的最新约定')
    need(all(f['previous']!=h for f in P.open_issues(p,t)),'返修须有实际差异')
    r=dict(project=p['id'],version=p['version'],task=t['id'],owner=t['owner'],turn=t['turn'],spec=x['spec'],
           inputs=x['inputs'],hash=h,adoption=x['adoption'],context=x['context'],checks=P.evaluate(p,t,files),
           repairs=[f['id'] for f in P.open_issues(p,t)],paths=manifest(files),files=files,test=line(test,260),at=now(),
           start=x.get('started'),process=t['process'],origin='本机生成器' if observed else
           ('本机观察到程序执行，模型未核实' if t['process'] else '开发席提交，模型来源未核实'))
    if p.get('protocol'):
        from .requirements import proofs
        r['requirements']=proofs(p,t,r)
        if p['protocol']==4:
            from .targets import evidence as goal_evidence
            r['targetProofs']=goal_evidence(t,r)
    if evidence:
        r.update(external=evidence,origin='外部运行与交付回执，供应商身份未核实')
        t.pop('remote')
    # Keep optional display metadata separate from the sealed result and the task context.
    reported=b.get('model') or (x.get('model') if now()-x['at']<=12000 else '')
    if type(reported) is str and 0<len(reported)<=64:t['submittedModel']=reported
    t.update(result=r,reviewRev=p['rev']+1,seal=digest(r),lease=None,state='SUBMITTED',reason='等待核对文件与自测记录',failures=0)
    for f in P.open_issues(p,t):f.update(state='RECHECK',new=h)
    mirror(p,t)
    if any(c['status']!='PASS' for c in r['checks']):t['reason']='验收条件未满足，请核查并退回'
    t['receipt']=digest({k:v for k,v in r.items() if k!='files'})
    history(p,t['name']+'已交回 '+str(len(files))+' 个文件。'+r['test'][:130],t['id'],'lead','report',reference(p,t))
    if observed:approve(p,t,t['seal'],starter=starter)
def approve(p,t,seal,evidence=None,starter=None,observation=None,reviews=None,live=None):
    active(p)
    need(t['state']=='SUBMITTED' and seal==t['seal']==digest(t['result']),'当前提交已变化，请重新核对')
    from .external import require_live
    require_live(p,live,t['id'])
    r=t['result']
    need(r['spec']==spec(p,t) and r['inputs']=={k:task_of(p,k)['result']['hash'] for k in t['deps']}
         and all(task_of(p,k)['state']=='ACCEPTED' for k in t['deps']),'输入版本已变化')
    P.validate_result(p,t,r)
    if (p.get('dispatch') or {}).get('reviewer'):
        a=p['dispatch'];v=t.get('direction') or {}
        need(v.get('verdict')=='allow' and v.get('seal')==t['seal'] and
             v.get('binding')==digest([p['id'],t['id'],t['seal'],a['pool'],a['reviewer']]),'缺少本轮方向复核或存在异议')
    if p.get('protocol'):
        from .requirements import record
        record(p,t,{} if reviews is None else reviews,now())
    C.record(p,t,observation,now())
    pending=P.open_issues(p,t)
    if pending:
        need(r['repairs']==[f['id'] for f in pending],'未覆盖本次全部返修')
        for f in pending:
            need(f['state']=='RECHECK' and f['turn']==t['turn'] and f['previous']!=f['new']==r['hash'],'请核对返修版本')
            note=evidence.get(f['id']) if isinstance(evidence,dict) else evidence if len(pending)==1 else None
            f.update(state='CLOSED',atClosed=now(),evidence=line(note,240),closedVersion=p['version'])
            history(p,'已复验返修。'+f['evidence'],'audit',t['id'],'message',f['id'])
        t['fix']=pending[-1].copy()
    if p.get('protocol'):
        t['release']=dict(at=now(),seal=t['seal'],scope='downstream',verifier='local-operator',
                          basis=digest([t['seal'],t.get('proof'),t.get('reviews'),t.get('observation')]),
                          online=bool(p.get('backend')))
    t.update(state='ACCEPTED',reason='')
    history(p,t['name']+'的文件可以交给下游使用。','audit','lead','message',reference(p,t))
    if all(i['state']=='ACCEPTED' for i in p['tasks']):
        from audit import verify_bytes
        candidate=bundle(p,starter)
        h=sha(candidate)
        need(candidate==bundle(p,starter),'两次构建结果不一致')
        verify_bytes(candidate,h)
        p.update(phase='review',candidate=h)
        history(p,'已复建并核对全部文件。请试用候选，再决定是否接收。','audit','lead','report')

def operator(p,b,starter=None,live=None):
    action=b.get('action')
    floor=p['control']
    if action=='approve':
        t=task_of(p,b['id'])
        # The sealed task is checked again by approve(). Unrelated completions are safe.
        floor=max(p.get('reviewFence',0),t.get('reviewRev',floor))
    need(type(b.get('rev')) is int and floor<=b['rev']<=p['rev'],'状态已变化，请刷新后重试')
    if action in ('pause','resume','revise','archive'):p['reviewFence']=p['rev']+1
    need(p['phase'] not in ('accepted','recorded') or action=='revise','该版已接收，请先变更目标')
    need(p['phase']!='archived','已终止的项目仅供查阅')
    if action=='revisit':
        active(p)
        t=task_of(p,b['id'])
        need(t['state']=='SUBMITTED' and t['seal']==b['seal'] and (t.get('direction') or {}).get('verdict')=='hold'
             and b.get('approved') is True,'请核对被挂起的当前提交')
        t.pop('direction')
        t['reason']='等待重新复核方向'
        t['reviewRev']=p['rev']+1
        history(p,'主控要求重新复核。'+line(b.get('reason'),180),'lead','audit')
        return
    if action=='freeze':
        active(p)
        if p.get('assurance'):
            C.freeze(p,b,now())
            history(p,'逐项确认了需求、素材及正反例，已开放相应任务。')
            return
        need(p.get('preparing') and not p['total'] and not p['grants'] and b.get('approved') is True,'请先确认原始任务书')
        p['preparing']=False
        p['baseline']=dict(at=now(),specs={t['id']:spec(p,t) for t in p['tasks']})
        history(p,'已确认需求、素材范围和验收标准，开放领取。')
        return
    if action=='archive':
        need(p['phase'] in ('active','paused') and not any(t['lease'] or t.get('remote') or (t.get('stop') or {}).get('external') for t in p['tasks']),'请先停止进行中的任务')
        need(b.get('stopped') is True,'请确认所有旧进程均已停止')
        note=line(b['reason'],240)
        p.update(phase='archived',grants={},archived=note)
        history(p,'主控终止本计划。'+note)
        return
    if action=='apply':return changes.apply(p,b)
    if action=='supersede':
        active(p)
        t=task_of(p,b['id'])
        f=next((f for f in P.open_issues(p,t) if f['id']==b['issue']),None)
        need(f and not t['lease'] and not t['result'] and p['version']>f['version'],'须先变更全局目标并停止原任务')
        f.update(state='SUPERSEDED',evidence=line(b['reason'],240),closedVersion=p['version'],atClosed=now())
        mirror(p,t)
        history(p,'新版目标替代原要求。'+f['evidence'],'lead',t['id'],'message',f['id'])
    elif action=='pause':
        active(p);p['phase']='paused';p['epoch']=p.get('epoch',0)+1
        for t in p['tasks']:
            if t['lease'] or t.get('remote'):
                stop(p,t)
        history(p,'已暂停领取和提交。外部进程是否停止须单独确认。')
    elif action=='resume':
        need(p['phase']=='paused','项目未暂停')
        p['phase']='active';history(p,'已恢复，失效的旧租约不会恢复。')
    elif action=='revise':
        goal=line(b.get('goal'),600)
        need(not any(t['lease'] for t in p['tasks']) or not p['runner'],'请先暂停在途程序并核实退出')
        need(not p.get('runner') or b.get('stopped') is True,'请核对在途程序和新版范围')
        need(all(remaining(p,t) for t in p['tasks']),'剩余执行次数不足，原版本保留。请复盘后另建项目。')
        need(goal!=p['goal'] or (p['mode']=='quick' and b.get('items')!=p['items']) or
             (p['mode']=='custom' and (b.get('accept')!=p['accept'] or b.get('avoid')!=p['avoid'])),'请写明变更内容')
        for t in p['tasks']:stop(p,t)
        p.update(goal=goal,version=p['version']+1,candidate='',phase='active',grants={},review=None)
        if p['mode']=='quick':
            items=[line(x,100) for x in b.get('items',[]) if x.strip()]
            need(1<=len(items)<=30,'请输入 1 至 30 条初始事项')
            p['items']=items
        else:p.update(accept=line(b.get('accept'),360),avoid=line(b.get('avoid'),360))
        for t in p['tasks']:
            reset(p,t,'目标已变更，按新版执行。')
        p.pop('baseline',None)
        if p.get('assurance'):
            C.invalidate(p,[t['id'] for t in p['tasks']])
        history(p,'启用新目标，旧卡、租约和交付资格已撤销。历史已保留。')
    elif action=='grant':return grant(p,b['id'])
    elif action=='approve':approve(p,task_of(p,b['id']),b.get('seal'),b.get('evidence'),starter,b.get('observation'),b.get('reviews'),live)
    elif action=='retry':
        active(p);t=task_of(p,b['id'])
        need(t['state']=='BLOCKED' and b.get('stopped') is True and remaining(p,t),'须确认旧进程停止且有余量')
        if t['failures']>=2:t['reason']=line(b.get('reason'),180)
        if t.get('stop'):
            need(not t['stop'].get('external') or t['stop'].get('cancelled'),'等外部取消对账完成')
            if t['stop'].get('needsEvidence') and not t['stop'].get('exited'):
                need(b.get('stopEvidence') and line(b['stopEvidence'],240),'请填写已停止或撤销写入权限的证据')
            if p['runner'] and t['stop'].get('process') and not t['stop'].get('exited'):
                need(b.get('stopEvidence') and line(b['stopEvidence'],240),'未观察到旧进程退出，请核实宿主停机证据')
            t['lastStop']=dict(t['stop'],confirmed=now(),evidence=line(b.get('stopEvidence') or '主控已确认旧进程停止',240))
            if t['lastStop'].get('external'):t['lastStop']['external'].pop('job',None)
            t['stop']=None
        if t['failures']<2:t['reason']='已确认重试，请按任务卡执行。'
        t['state']='READY';history(p,t['name']+'已重新开放领取。')
    elif action=='return':
        t=task_of(p,b['id'])
        need(p['mode']=='custom' and p['phase'] in ('review','active') and t['result'] and t['seal']==b.get('seal'),'只能退回当前提交')
        reason=line(b.get('reason'),200)
        need(all(f['reason']!=reason for f in P.open_issues(p,t)),'请写明本次仍未解决的具体问题，避免重复返修')
        invalidate(p,t['id'],reason)
    elif action=='accept':
        from .external import require_live
        require_live(p,live)
        need(p['phase']=='review' and p['candidate']==b.get('candidate')==sha(bundle(p,starter)),'不是当前候选')
        need(b.get('tried') is True and p.get('downloaded')==p['candidate'],'请先下载并试用同一候选')
        if p.get('assurance'):C.pair({k:b.get(k) for k in ('positive','negative')})
        review=dict(positive=line(b.get('positive'),240),negative=line(b.get('negative'),240),
                    at=now(),candidate=p['candidate'],kind='本机人工记录，未认证独立身份')
        if p.get('backend'):
            need(getattr(live,'checkRevision',None)==p['rev'] and 0<live.observed<=review['at']
                 and set(live.byTask)=={t['id'] for t in p['tasks']}
                 and all(0<v<=live.observed for v in live.byTask.values()),
                 '外部试用需要提交检查点和重新核验')
            review.update(scope='observed_only',asOf=live.observed,checkRevision=live.checkRevision,
                policy=digest(p['backend']),byTask=live.byTask,publicationAuthorized=False,
                bindings={t['id']:t['result']['external']['binding'] for t in p['tasks']})
            p.update(phase='recorded',review=review)
            history(p,'已记录外部试用快照，不能作为当前授权或发布许可。','lead','audit')
            return dict(phase=p['phase'],asOf=live.observed,publicationAuthorized=False)
        p.update(phase='accepted',review=review)
        history(p,'本机使用人已记录试用结果和反例。未向外发布。','lead','audit')
    else:raise ValueError('不支持的操作')

def agent(p,b):
    t=authorized(p,b)
    op=b.get('action')
    if op=='claim':
        job=claim(p,t)
        if b.get('compact') is True or len(encode(job))>W.MAX_TEXT:
            job.pop('inputs')
        return job
    if op=='sync':
        result=P.snapshot(p,t)
        cursor=b.get('cursor',0)
        if type(cursor) is not int or not 0<=cursor<=len(p['changes']):cursor=0
        result['updates']=[dict(seq=i+1,reason=item['reason']) for i,item in enumerate(p['changes'])
                           if i>=cursor and t['id'] in item['tasks']]
        result['hasMore']=len(result['updates'])>12
        result['updates']=result['updates'][:12]
        if result['hasMore']:result['cursor']=result['updates'][-1]['seq']
        result.update(state=t['state'],turn=t['turn'])
        return result
    if op=='adopt':return adopt(p,t,b)
    if op in ('propose','dispute'):
        x=lease(p,t,b)
        need(b.get('context')==x['context'],'请刷新约定')
        note=line(b['reason'],200)
        need(len(p['requests'])<128,'提议已达上限')
        item=dict(id=reference(p,t)+'-'+str(len(p['requests'])+1),task=t['id'],reason=note,at=now(),kind=op)
        if op=='dispute':
            k=b['decision']
            need(k in P.decisions(p,t),'当前工位未订阅此约定')
            item['decision']=k
            p['decisions'][k]['dispute']=item['id']
            affected=P.descendants(p,p['decisions'][k]['readers'])
            for other in p['tasks']:
                if other['id'] in affected:reset(p,other,'约定有异议，等待裁决')
            C.invalidate(p,affected)
            reopen(p)
            p['changes'].append(dict(at=now(),tasks=sorted(affected),reason=note,version=p['version']))
        p['requests'].append(item)
        history(p,note,t['id'],'lead','report')
        return dict(id=item['id'])

    if op=='pulse':pulse(p,t,b)
    elif op=='submit':receive(p,t,b,b.get('files'),b.get('test'))
    elif op=='fail':
        lease(p,t,b);stop(p,t);t['state']='BLOCKED';t['reason']=line(b.get('reason'),180);t['failures']+=1
        history(p,'本次执行未交付。'+t['reason'],t['id'],'lead','report',reference(p,t))
    else:raise ValueError('开发席不支持此操作')
    if op=='pulse':
        return dict(state=t['state'],context=P.context(p,t),cursor=len(p['changes']),adopted=bool(t['lease']['adoption']))
    return dict(state=t['state'])

class Store:
    def __init__(self,path,starter=None):
        self.starter=starter
        self.path=path
        if path.exists():
            with self.tx(False) as db:
                if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").fetchone():
                    row=db.execute("SELECT body FROM projects LIMIT 1").fetchone()
                    need(not row or json.loads(row[0]).get('schema') in (2,3),'检测到旧版数据，原库不变。请用独立目录启动新版。')
        with self.tx() as db:
            db.execute('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, rev INTEGER, body BLOB, seal TEXT)')
            db.execute('CREATE TABLE IF NOT EXISTS requests (rid TEXT PRIMARY KEY, spec TEXT, project TEXT)')
            db.execute('CREATE TABLE IF NOT EXISTS ledger (id TEXT, rev INTEGER, kind TEXT, at INTEGER, seal TEXT, parent TEXT, body BLOB, PRIMARY KEY(id,rev))')
            archive.setup(db)
            W.setup(db)
    @contextmanager
    def tx(self,write=True):
        db=sqlite3.connect(self.path,timeout=8,isolation_level=None)
        try:
            db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield db
            db.commit()
        except BaseException:
            db.rollback();raise
        finally:db.close()
    def load(self,db,pid):
        row=db.execute('SELECT body,seal,rev FROM projects WHERE id=?',(pid,)).fetchone()
        need(row and row[1]==sha(row[0]),'项目未找到或当前状态损坏')
        p=archive.read(db,row[0])
        need(p['id']==pid and p['rev']==row[2],'版本异常')
        return p
    def save(self,db,p,kind):
        need(p.get('schema')==2,'旧版数据请使用原程序打开，新版请使用单独目录')
        p['rev']+=1
        if kind not in ('pulse','sync','receipt'):p['control']=p['rev']
        W.update(db,p,kind)
        raw=archive.pack(db,p);h=sha(raw)
        last=db.execute('SELECT seal FROM ledger WHERE id=? ORDER BY rev DESC LIMIT 1',(p['id'],)).fetchone()
        db.execute('INSERT INTO ledger VALUES (?,?,?,?,?,?,?)',(p['id'],p['rev'],kind,now(),h,last[0] if last else '',b'' if kind=='pulse' else archive.history(raw)))
        db.execute('INSERT OR REPLACE INTO projects VALUES (?,?,?,?)',(p['id'],p['rev'],raw,h))
    def create(self,b,runner='',request='',initialize=None,template=False):
        p=plan(b,self.starter,template)
        p['runner']=runner
        if runner:
            p['parallel']=min(p['parallel'],2)
            history(p,'已授权本机执行器，交回后需人工核对。')
        with self.tx() as db:
            if request:
                need(re.fullmatch('[0-9a-f]{32}',request),'无效的请求号')
                signature=digest([b,runner])
                existing=db.execute('SELECT spec,project FROM requests WHERE rid=?',(request,)).fetchone()
                if existing:
                    need(existing[0]==signature,'同号请求内容冲突，请另建项目')
                    return existing[1]
                db.execute('INSERT INTO requests VALUES (?,?,?)',(request,signature,p['id']))
            need(not db.execute('SELECT 1 FROM projects WHERE id=?',(p['id'],)).fetchone(),'项目编号冲突')
            if 'prior' in b:
                prior=b['prior']
                need(p.get('assurance') and isinstance(prior,dict) and set(prior)=={'id','version','candidate'},'上阶段引用无效')
                old=self.load(db,prior['id'])
                need(not old.get('backend'),'外部历史候选不可直接转作新项目输入')
                need(old['phase']=='accepted' and old['version']==prior['version'] and old['candidate']==prior['candidate']
                     and old['review']['candidate']==old['candidate'] and sha(bundle(old,self.starter))==old['candidate'],
                     '请先核对并接收上一阶段的同一候选')
                p['prior']=dict(prior,name=old['name'])
                history(p,'已关联上一阶段的接收记录，不自动复制文件。')
            if initialize:initialize(p)
            self.save(db,p,'create')
        return p['id']
    def apply(self,pid,kind,fn):
        with self.tx() as db:
            p=self.load(db,pid)
            need(p.get('schema')==2 and (not p.get('assurance') or p.get('protocol')==4),
                 '旧版项目仅供历史核查，请在独立目录开始新阶段')
            expire(p)
            result=fn(p)
            if kind!='sync' or p['control']>p['rev']:self.save(db,p,kind)
            return result
    def read(self,pid):
        with self.tx(False) as db:p=self.load(db,pid)
        if any(t['lease'] and t['lease']['until']<=now() for t in p['tasks']):
            self.apply(pid,'expired',lambda _:None)
            return self.read(pid)
        return p
    def listing(self,recent=False):
        with self.tx(False) as db:
            order='pinned DESC,updated DESC,pid LIMIT 12' if recent else 'rowid DESC'
            return [dict(id=k,name=n) for k,n in db.execute('SELECT pid,name FROM catalog ORDER BY '+order)]
