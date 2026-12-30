"""Provider-neutral, transactional handoff. The external executor alone owns its leases."""
from . import engine as E, policy as P, contract as C, dispatch as D
from .build import digest,spec,need,encode
import re

def bind(p,policy,key):
    need(p.get('protocol')==4 and p['mode']=='custom' and p.get('assurance')=='strict' and not p['runner'] and
         not p['grants'] and not p.get('dispatch'),'外部执行要求独立的严格项目，不能混用接入卡或本机执行器')
    need(not any(t.get('assets') for t in p['tasks']),'外部执行未开放素材传输')
    D.validate(policy['pool'],key,[t['id'] for t in p['tasks']])
    need(not policy['pool'].get('reviewer'),'外部模式由主控逐项复核，不能混用本机纠察路由')
    if p.get('backend'):
        need(p['backend']==policy,'外部执行环境或路由已改变，请恢复原配置或新建阶段')
    else:
        need(not p['total'] and not p.get('backendRetired'),'不能接管已有执行记录的项目')
        p['backend']=policy
        E.history(p,'已绑定外部执行环境。仅观察，等待主控授权。')

def pin(p):
    return digest([p['id'],p['version'],p.get('epoch',0),p['backend'],p.get('baseline'),
                   [[t['id'],spec(p,t),t['turn'] if t['state']=='BLOCKED' else None] for t in p['tasks']]])

def ticket(p,t,route,issued):
    return dict(schema=1,project=p['id'],version=p['version'],task=t['id'],turn=t['turn'],
        spec=spec(p,t),context=P.context(p,t),inputs={k:E.task_of(p,k)['result']['hash'] for k in t['deps']},
        backend=digest(p['backend']),route=route,issued=issued)

def choices(p,available):
    pool=p['backend']['pool']
    busy={z['lane'] for t in p['tasks'] for z in (t.get('remote'),(t.get('stop') or {}).get('external')) if z}
    gates=E.allowed(p)
    for t in p['tasks']:
        k=t['id']
        if gates[k]:continue
        if k not in pool['tasks'] or t.get('assets'):
            gates[k]='未获路由授权或含未开放的素材'
            continue
        rows=[(D.rank(pool,t,r),r) for r in pool['routes'] if r['id'] in available and r['lane'] not in busy]
        eligible=[(n,r) for n,r in rows if n>0]
        if not eligible:gates[k]='等获准且能力匹配的空闲执行端'
    return gates

def reserve(p,k,route,available,live=None):
    t=E.task_of(p,k)
    need(not choices(p,available)[k],'当前任务不能外发')
    pool=p['backend']['pool']
    r=next((v for v in pool['routes'] if v['id']==route),None)
    need(r and route in available and D.rank(pool,t,r)>0,'执行路由未获授权')
    need(not any(z and z['lane']==r['lane'] for u in p['tasks'] for z in
                 (u.get('remote'),(u.get('stop') or {}).get('external'))),'执行通道正在使用')
    if t['deps']:
        need(isinstance(live,Live),'交接前请重新核对前置结果')
        live.consume(p,ancestors(p,t['deps']))
    job=E.open_attempt(p,t,True)
    job.pop('token')
    # Large inputs must use a separately approved artifact transport.
    grant=ticket(p,t,route,E.now())
    job.update(grant=grant,origin=p['origin'],route=route)
    need(len(encode(job))<=48000,'外发任务及输入超过 48 KB，请拆分后再授权')
    x=t['remote']
    x.update(key=digest(grant),grant=grant,lane=r['lane'],route=route,issue='',run='',
             phase='待发送',job=job,dispatched=False)
    E.history(p,'已批准外发，等待执行端确认。','lead','audit','message',E.reference(p,t))
    return x['key']

def current(p,t,key):
    x=t.get('remote')
    E.active(p)
    need(x and x['key']==key and t['state'] in ('CLAIMED','RUNNING'),'外部任务已撤权或已收件')
    need(C.confirmed(p,t) and ticket(p,t,x['route'],x['grant']['issued'])==x['grant']
         and digest(x['grant'])==key and x['spec']==spec(p,t) and x['context']==P.context(p,t)
         and all(E.task_of(p,d)['state']=='ACCEPTED' and E.task_of(p,d)['result']['hash']==h
                 for d,h in x['inputs'].items()),'任务依据或前置结果已变化')
    return x

def journal(p,x,action,state):
    # Part of the SQLite project and its sealed revision history.
    ident=action+'.'+x['key']
    log=p.setdefault('externalWrites',{})
    old=log.get(ident,{})
    if state in ('preparing','unsent') and old.get('state') in ('unknown','confirmed'):return
    log[ident]=dict(task=x['job']['id'],epoch=p.get('epoch',0),issue=x['issue'],
                    state=state,at=E.now(),attempt=old.get('attempt',0)+int(state=='unknown'))

def interrupted(p):
    for t in p['tasks']:
        x=t.get('remote') or (t.get('stop') or {}).get('external')
        if not x:continue
        for action,flag in [('create','creating'),('assign','sent')]:
            record=p.get('externalWrites',{}).get(action+'.'+x['key'],{})
            if record.get('state')=='preparing':
                x.pop(flag,None)
                journal(p,x,action,'unsent')
                x['phase']='上次发送前中断，未提交请求'

def observe(p,t,key,ob):
    x=current(p,t,key)
    need(ob['issue'] and (not x['issue'] or x['issue']==ob['issue']),'外部工单不一致')
    need(not ob.get('assigned') or x.get('sent'),'未批准的外部分配')
    need(not (ob.get('running') or ob.get('delivery')) or ob.get('assigned'),'缺少本次分配证据')
    x['issue']=ob['issue']
    if ob.get('assigned') and not x['dispatched']:
        x['dispatched']=True
        journal(p,x,'assign','confirmed')
        ref=E.reference(p,t)
        E.history(p,t['task'],'lead',t['id'],'dispatch',ref)
        for dep in t['deps']:
            E.history(p,'移交已核对的'+E.task_of(p,dep)['name']+'成果，用于'+t['name'],dep,t['id'],'handoff',ref)
    chain=ob.get('chain',[])
    if ob.get('run'):
        need(type(chain) is list and chain and len(chain)<=128 and len(set(chain))==len(chain)
             and all(re.fullmatch('[a-zA-Z0-9_-]{1,100}',v) for v in chain)
             and chain[-1]==ob['run'] and chain[:len(x.get('chain',[]))]==x.get('chain',[]),
             '外部运行缺少连续的执行依据，拒绝倒退或分叉')
        x['chain']=chain
        if ob.get('failed'):x['failedRun']=ob['run']
        need(not ob.get('delivery') or ob['run']!=x.get('failedRun'),'失败轮次不可再次提交')
    elif x.get('chain'):need(False,'外部运行历史暂不可见')
    x['picked']=bool(x.get('picked') or ob.get('picked'))
    x.update(phase=ob['phase'],run=ob.get('run',''),at=E.now() if ob.get('running') else 0)
    t['state']='RUNNING' if ob.get('running') else 'CLAIMED'
    t['reason']=x['phase']
    if not ob.get('delivery'):return
    d=ob['delivery']
    need(x['dispatched'] and ob['success'] and x['run'] and d['key']==key and
         d['issue']==x['issue'] and d['run']==x['run'] and d['context']==x['context'] and
         ob['actor']==p['backend']['actors'][x['route']],'回执与执行端、交付轮次或上下文不一致')
    for u in p['tasks']:
        seen=(u.get('result') or {}).get('external',{})
        need(not seen or (seen['issue']!=x['issue'] and seen['run']!=x['run'] and seen['receipt']!=ob['receipt']),
             '外部运行、工单或回执标识重复')
    ack=dict(context=x['context'],turn=t['turn'],versions={k:v['version'] for k,v in P.decisions(p,t).items()})
    need(digest(d.get('ack'))==digest(ack),'外部执行端未明确确认本轮约定版本')
    if ack['versions']:x['adoption']=dict(ack,at=E.now())
    ev=dict(chain=chain,ack=d['ack'],picked=x['picked'],grant=x['grant'],key=key,issue=x['issue'],run=x['run'],actor=ob['actor'],
            receipt=ob['receipt'],jobHash=digest(x['job']),output=digest(d['files']))
    need(all(re.fullmatch('[a-zA-Z0-9_-]{1,100}',ev[k]) for k in ('issue','run','actor','receipt')),'外部标识不合法')
    ev['binding']=digest(ev)
    E.record_delivery(p,t,{},d['files'],d['test'],x,evidence=ev)


def ancestors(p,keys):
    result=set(keys)
    for _ in p['tasks']:
        result.update(k for t in p['tasks'] if t['id'] in result for k in t['deps'])
    return result

def selection(p,task=None):
    if task and any(t['id']!=task and t['state']!='ACCEPTED' for t in p['tasks']):
        return ancestors(p,[task])
    return {t['id'] for t in p['tasks']}

def checkpoint(p,keys):
    return digest([pin(p),p['phase'],p['candidate'],p['control'],
                   [(k,E.task_of(p,k)['state'],E.task_of(p,k)['seal']) for k in sorted(keys)]])

class Live:
    """In-memory, single-use fence. Never accepted from a JSON request or persisted."""
    def __init__(self,p,keys,started):
        self.stamp=checkpoint(p,keys)
        self.started=started
    def consume(self,p,keys):
        import time
        need(self.stamp==checkpoint(p,keys) and 0<=time.monotonic()-self.started<=30,
             '外部复核超时或本地状态已改变，请重试')
        self.stamp=None

def require_live(p,live,task=None):
    if p.get('backend'):
        need(isinstance(live,Live),'此操作需要在线复核')
        live.consume(p,selection(p,task))


class Superseded(ValueError):
    """A positive observation of replacement, not a timeout or missing list."""

def withdraw(p,k,seal):
    t=E.task_of(p,k)
    need(t['seal']==seal and t['result'] and p['phase'] in ('active','review'),'交付已更换')
    previous=t['result']['external']
    affected=P.descendants(p,[k])
    reason='原外部执行已被替代或撤回，请重新核实后授权'
    for u in p['tasks']:
        if u['id'] in affected:E.reset(p,u,reason)
    E.reopen(p)
    p['changes'].append(dict(at=E.now(),tasks=sorted(affected),reason=reason,version=p['version'],
                             revoked=dict(task=k,seal=seal,binding=previous['binding'])))
    E.history(p,reason,'audit','lead')

