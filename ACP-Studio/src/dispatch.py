"""Exact assignments for the existing one/two-slot scheduler. No model or platform dependencies."""
from itertools import combinations
import re
from .build import need,digest,spec
from . import policy as P,contract as C

def ident(key):
    return isinstance(key,str) and re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}',key)

def valid_model(name):
    return (type(name) is str and re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_./:+-]{0,62}',name)
            and not re.search(r'(?:sk-|ghp_|password|bearer|token|\.\.|//|[A-Za-z0-9]{28})',name,re.I))

def validate(pool,key,task_ids):
    need(type(pool) is dict and {'schema','key','routes','tasks'}<=pool.keys()<={'schema','key','routes','tasks','reviewer','refreshBudget'},
         '请核对模型池字段')
    need(type(pool['schema']) is int and pool['schema']==1 and key==pool['key'],'模型池与项目不匹配')
    budget=pool.get('refreshBudget',0)
    need(type(budget) is int and 0<=budget<=32,'每次授权可追加 0 至 32 次到期实测')
    routes=pool['routes']
    need(type(routes) is list and 1<=len(routes)<=32,'每池 1 至 32 条路由')
    ids=set()
    for r in routes:
        need(type(r) is dict and set(r)=={'id','model','lane','skills','source'},'路由字段不符')
        need(ident(r['id']) and ident(r['lane']) and r['id'] not in ids,'请核对路由编号和共享资源')
        ids.add(r['id'])
        need(valid_model(r['model']),'请使用可公开的模型 ID，路由参数留在适配器')
        need(type(r['skills']) is dict and 1<=len(r['skills'])<=16 and
             all(ident(k) and type(v) is int and 1<=v<=5 for k,v in r['skills'].items()),'能力评分须为 1 至 5 的整数')
        need(type(r['source']) is str and 6<=len(r['source'])<=200 and r['source'].isprintable()
             and re.fullmatch(r'(?:https://[A-Za-z0-9.-]+(?:/[^ \\]*)?|test:[A-Za-z0-9_.-]+)',r['source']) and not any(c in r['source'] for c in ('?','#','@')),
             '请登记能力证据的公开链接或项目实测编号 test:...')
    reviewer=pool.get('reviewer')
    if 'reviewer' in pool:
        need(ident(reviewer) and reviewer in ids and len(ids)>1,'纠察席须为独立路由')
        guard=next(r for r in routes if r['id']==reviewer)
        need('review' in guard['skills'] and all(r['id']==reviewer or r['lane']!=guard['lane'] for r in routes),'纠察席须有 review 能力及独立通道')
    need(type(pool['tasks']) is dict and set(task_ids)<=set(pool['tasks']) and len(pool['tasks'])<=8 and all(ident(k) for k in pool['tasks']),'模型池须覆盖当前任务书，含预留分工最多八项')
    for row in pool['tasks'].values():
        need(type(row) is dict and {'skills','allow'}<=row.keys()<={'skills','allow','priority'},'请逐项限定可使用的路由和能力')
        allow=row['allow'];skills=row['skills'];priority=row.get('priority',0)
        need(type(priority) is int and 0<=priority<=9 and type(skills) is list and 1<=len(skills)<=8 and
             all(ident(k) for k in skills) and len(set(skills))==len(skills),'任务能力或优先级无效')
        need(type(allow) is list and allow and all(ident(k) for k in allow) and set(allow)<=ids-{reviewer} and len(set(allow))==len(allow),'允许的执行路由无效')

def authorization(p,pool,runner):
    return dict(pool=digest(pool),runner=runner,project=p['id'],version=p['version'],reviewer=pool.get('reviewer'),
                pins={t['id']:spec(p,t) for t in p['tasks']})

def guard(p,t,pool,runner):
    a=p.get('dispatch',{})
    if a.get('project')!=p['id'] or a.get('version')!=p['version']:return '项目方向或版本已变，请重新授权'
    if a.get('pool')!=digest(pool) or p['runner']!=runner or a.get('runner')!=runner:return '模型池或执行器已变化'
    if t['id'] not in pool['tasks']:return '分工缺少能力要求'
    if a.get('pins',{}).get(t['id'])!=spec(p,t) or not C.confirmed(p,t):return '任务依据已变，请核对方向并重新授权'
    if any(d.get('dispute') for d in P.decisions(p,t).values()):return '约定有异议'
    return ''

def rank(pool,t,route):
    row=pool['tasks'][t['id']]
    if route['id'] not in row['allow']:return 0
    levels=[route['skills'].get(k,0) for k in row['skills']]
    return sum(levels)*100//len(levels) if min(levels)>0 else 0

def choose(p,pool,runner,live,held=None):
    from .engine import allowed
    held=held or {}
    free=min(p['cap']-p['total'],p['parallel']-sum(bool(t['lease']) for t in p['tasks']))
    unavailable={slot.get('dispatch',{}).get('lane') for t in p['tasks'] for slot in (t.get('lease') or {},t.get('stop') or {})}
    gates=allowed(p)
    for t in p['tasks']:
        k=t['id']
        gates[k]=gates[k] or guard(p,t,pool,runner) or held.get(k) or ''
    return select(p,pool,live,free,unavailable,gates)

def select(p,pool,live,free,unavailable,gates):
    """Solve the two-seat assignment problem independently of the execution backend."""
    options=[]
    for t in p['tasks']:
        k=t['id']
        why=gates[k]
        if why:
            gates[k]=why
            continue
        routes=[r for r in pool['routes'] if rank(pool,t,r)]
        available=[r for r in routes if r['id'] in live]
        ready=[r for r in available if r['lane'] not in unavailable]
        gates[k]=('无获准的能力匹配' if not routes else '等待可用路由实测' if not available else
                  '共享通道占用中' if not ready else '等待并发名额')
        for r in ready:
            priority=pool['tasks'][k].get('priority',0)
            options.append((t,r,(priority,rank(pool,t,r),len(P.descendants(p,[k])))))
    result=[];best=(0,)
    # The hard process limit is two. At most 8*32 edges, so examine all compatible pairs.
    for count in range(min(free,2),0,-1):
        for group in combinations(options,count):
            if count==2:
                (a,x,_),(b,y,_)=group
                if a['id']==b['id'] or a['owner']==b['owner'] or P.resource(a)==P.resource(b) or x['lane']==y['lane']:continue
            score=(count,)+tuple(sum(v) for v in zip(*(entry[2] for entry in group)))
            if score>best:best,result=score,group
        if result:break
    picks=[]
    for t,r,s in result:
        gates[t['id']]=''
        picks.append(dict(task=t['id'],route=r['id'],model=r['model'],lane=r['lane'],fit=s[1],turn=t['turn']+1))
    return dict(picks=picks,gates=gates)
