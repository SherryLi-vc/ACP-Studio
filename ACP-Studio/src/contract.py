"""Translate owner-confirmed task criteria into scoped, revision-bound gates."""
import re
from .build import digest,need,spec

def actor(value):
    need(isinstance(value,str) and re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}',value)
         and value not in ('lead','audit','review'),'执行人代号请使用字母、数字、下划线或连字符')
    return value

def start(p,b):
    from .engine import line
    policy=b.get('assurance','review')
    need(policy in ('strict','review'),'请选择规则必需或允许记录人工复核')
    p.update(protocol=4,originSource='original' if b.get('origin') else 'goal',assurance=policy,origin=line(b.get('origin',p['goal']),600),preparing=True)

def coverage(t):
    if t['probe']:return 'probe'
    if any({'equals','source','decision'} & x.keys() for x in t['checks']):return 'comparison'
    return 'shape' if t['checks'] else 'manual'

def manual(p,t):
    from .requirements import mapping
    if p.get('protocol') and mapping(p,t):return False
    return bool(p.get('assurance')) and coverage(t) in ('manual','shape')

def constraints(p,t):
    if not p.get('assurance'):return []
    return [p['assurance'],digest(p['origin']),p.get('prior'),t.get('criteria')]

def pending(p):
    if not p.get('assurance'):return []
    return [t for t in p['tasks'] if not t.get('criteria')]

def ticket(p):
    tasks=pending(p)
    if not tasks:return ''
    return digest([p['id'],p['version'],len(p['changes']),[(t['id'],spec(p,t)) for t in tasks]])

def invalidate(p,ids):
    if not p.get('assurance'):return
    for t in p['tasks']:
        if t['id'] in ids:
            t.pop('criteria',None)
            t.pop('observation',None)
            if p.get('baseline'):p['baseline']['specs'].pop(t['id'],None)
    if len(pending(p))==len(p['tasks']):p.pop('baseline',None)

def pair(row):
    from .engine import line
    need(type(row) is dict and set(row)=={'positive','negative'},'请逐项填写正例和反例')
    positive=line(row['positive'],240)
    negative=line(row['negative'],240)
    need(positive!=negative,'正例和反例应有区别')
    return dict(positive=positive,negative=negative)

def freeze(p,b,at):
    tasks=pending(p)
    need(tasks and b.get('approved') is True and b.get('ticket')==ticket(p),'请核对最新任务书，逐项确认')
    rows=b.get('criteria')
    need(type(rows) is dict and rows.keys()=={t['id'] for t in tasks},'确认范围与待确认任务不一致')
    need(p['accept']!=p['avoid'],'请区分完成条件和拒绝条件')
    baseline=p.setdefault('baseline',dict(specs={}))
    for t in tasks:
        from .policy import decisions
        need(not any(v.get('dispute') for v in decisions(p,t).values()),'须先裁决有异议的约定')
        need(not t['lease'] and not t['result'],'在途或已交付的任务不能直接换标准')
        need(not manual(p,t) or p['assurance']=='review',t['name']+'还缺少值比对或入口验证，请在协作与决策中添加')
        need(type(rows[t['id']]) is dict,'每席须独立确认')
        item=dict(rows[t['id']])
        if p.get('protocol')==4:
            from .targets import bind
            coverage=bind(p,t,item.pop('targets',[]),item.pop('expectations',[]))
        t['criteria']=dict(pair(item),at=at)
        if p.get('protocol')==4:
            from copy import deepcopy
            t['targets']=deepcopy(t.get('targets',[])+rows[t['id']].get('targets',[]))
            t['criteria']['coverage']=coverage
        if p.get('protocol'):
            from .requirements import freeze as freeze_items
            t['criteria'].update(requirements=freeze_items(p,t),source=p['originSource'])
            if p['protocol']==4:
                from .requirements import outputs
                t['criteria']['outputs']=outputs(t)
        baseline['specs'][t['id']]=spec(p,t)
    if p.get('protocol'):
        from .policy import descendants
        scope={k:{t['id']:('direct' if t['id'] in d['readers'] else
                  'inherited' if t['id'] in descendants(p,d['readers']) else 'excluded') for t in p['tasks']}
               for k,d in p['decisions'].items()}
        trail=[]
        for c in p['changes']:
            if 'report' not in c:continue
            report=c['report']
            trail.append(dict(at=c['at'],reason=c['reason'],ticket=report['ticket'],patch=digest(c['patch']),
                              changed=c['tasks'],kept=report.get('preserved',{}),stop=report['stop']))
        baseline.update(protocol=p["protocol"],decisions=digest(p['decisions']),originSource=p['originSource'],
                        scope=scope,confirmedBy='local-operator',trail=trail)
    baseline.update(at=at,version=p['version'])
    p['preparing']=False

def confirmed(p,t):
    return not p.get('assurance') or (t.get('criteria') and
        (p.get('baseline') or {}).get('specs',{}).get(t['id'])==spec(p,t))

def record(p,t,observation,at):
    if not manual(p,t):return
    need(p['assurance']=='review','当前策略不允许仅人工核对')
    need(observation,'未配置值比对或入口验证，请记录正反例实测结果')
    t['observation']=dict(pair(observation),seal=t['seal'],at=at,kind='local')

def validate(p,t):
    need(confirmed(p,t),'任务验收依据已变化，请重新核对')
    if p.get('protocol')==4:
        from .targets import check
        check(p,t)
    if manual(p,t) and t['state']=='ACCEPTED':
        note=t.get('observation') or {}
        need(p['assurance']=='review' and note.get('seal')==t['seal'] and note.get('kind')=='local','缺少本轮人工核对记录')
        pair({k:note.get(k) for k in ('positive','negative')})
