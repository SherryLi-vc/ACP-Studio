from src.build import digest
from src import policy as P, contract as C

def evidence(p,t,ts):
    x=t['lease'] or t.get('remote') or {}
    r=t['result']
    at=x.get('at') or 0
    state='fresh' if at and 0<=ts-at<=12000 else 'stale' if at else 'none'
    proof=t.get('proof') or {}
    verdict='pending'
    if r:
        failed=any(c['status']!='PASS' for c in r['checks'])
        items=(r.get('requirements') or {}).values()
        failed=failed or any(i['status'] not in ('PASS','REVIEW') for i in items)
        if failed or proof.get('status') in ('FAIL','UNKNOWN'):verdict='failed'
        elif t['probe'] and proof.get('status')!='PASS':verdict='pending'
        elif any(i['status']=='REVIEW' for i in items):verdict='local' if t.get('reviews') else 'pending'
        elif t['probe']:verdict='passed'
        elif items or C.coverage(t)=='comparison':verdict='passed'
        elif t.get('observation'):verdict='local'
        else:verdict='unverified'
    ev=(r or {}).get('external') or {}
    return dict(registered=True,assigned=bool(x.get('dispatched') or ev),claimed=bool(t['lease'] or x.get('picked') or ev.get('picked')),
                acknowledged=bool((r or x).get('adoption')),run=x.get('run') or ev.get('run',''),attempts=t['turn'],heartbeat=state,at=at,
                processObserved=bool(t.get('process')),submitted=bool(r),check=verdict,
                coverage=C.coverage(t),released=t['state']=='ACCEPTED',providerVerified=False,usageVerified=False)
from src.engine import allowed as eligibility
from src.engine import now,dag,remaining,classify
from office.office import validate, snapshot, model_name


def expedition(p,cfg,room):
    """Allow-list only display fields. Never forward lease tokens, files or conversation text."""
    signals={a['id']:a for a in room['agents']}
    tasks={t['id']:t for t in p['tasks']}
    party=[]
    ts=now()
    for a in cfg['agents']:
        key=a['id']
        signal=signals.get(key,{})
        member={k:a[k] for k in ('id','name','role','post','agent','program','script') if k in a}
        member['state']=signal.get('state','unknown')
        for field in ('model','lastModel'):
            if model_name(signal.get(field)):member[field]=signal[field]
        lease=tasks.get(key,{}).get('lease') or {}
        if (member['state']=='running' and 0<=ts-lease.get('at',0)<=12000
                and lease.get('until',0)>ts and not a.get('codex')):
            member['skills']=lease.get('skills',[])
            member['mcp']=lease.get('mcp',[])
        party.append(member)
    return dict(id=p['id'],name=p['name'],version=p['version'],phase=p['phase'],
                external=bool(p.get('backend')),candidate=bool(p['candidate']),
                lead=cfg['lead'],agents=party,
                tasks=[{k:t[k] for k in ('id','name','deps','state','turn')} for t in p['tasks']])


def public(p):
    allowed=eligibility(p)
    data={k:p[k] for k in ('id','name','goal','version','runner','mode','phase','accept','avoid','candidate','review','rev','cap','total')}
    data.update(preparing=p.get('preparing',False),baseline=p.get('baseline'),decisions=p['decisions'],requests=[r for r in p['requests'] if not r.get('resolved')],
                issues=p['issues'],changeCount=len(p['changes']),verifier=p['verifier'],
                changes=[dict(at=c['at'],reason=c['reason'],tasks=c['tasks']) for c in p['changes'][-6:]],
                tasks=[],items=p.get('items',[]),events=p['events'][-12:][::-1],downloaded=p.get('downloaded')==p['candidate'])
    ts=now()
    data.update(protocol=p.get('protocol'),originSource=p.get('originSource'),origin=p.get('origin'),assurance=p.get('assurance'),prior=p.get('prior'),ticket=C.ticket(p),pendingCriteria=[t['id'] for t in C.pending(p)])
    data['baselineHash']=digest(p['baseline']) if p.get('baseline') and p.get('assurance') and not data['pendingCriteria'] else ''
    data['acknowledgments']={}
    for k,d in p['decisions'].items():
        related=[t for t in p['tasks'] if k in P.decisions(p,t)]
        times={t['id']:((t['result'] or t['lease'] or {}).get('adoption') or {}).get('at') for t in related}
        data['acknowledgments'][k]=dict(pending=[i for i,v in times.items() if not v],
            adopted=[i for i,v in times.items() if v],
            elapsed=max(0,max(times.values())-d['at']) if all(times.values()) else None)
    for t in p['tasks']:
        r=t['result'];x=t['lease'];s=t['state']
        out={k:t[k] for k in ('id','name','task','scope','turn','state','reason','seal','deps','failures','process')}
        assigned=(x or t.get('process') or {}).get('dispatch')
        if (p.get('dispatch') or {}).get('reviewer'):
            out['direction']=t.get('direction') or dict(verdict='pending',reason='等待方向复核')
        if p.get('protocol')==4:
            from src.requirements import outputs
            from src.targets import report
            out['targets']=report(t)
            out['outputs']=outputs(t)
            out['missingFiles']=[n for n in out['outputs']['required'] if r and not r['files'].get(n,'').strip()]
        if assigned:out['assignment']={k:assigned[k] for k in ('route','model','turn')}
        if p.get('protocol'):
            from src.requirements import mapping
            out.update(requirements=mapping(p,t),reviews=t.get('reviews',{}),release=t.get('release'))
        out.update(assignee=t['owner'],criteria=t.get('criteria'),observation=t.get('observation'),facts=evidence(p,t,ts))
        out.update(assets=t.get('assets',[]),fix=t.get('fix'),bound=t['id'] in p['grants'],remaining=remaining(p,t),ready=not allowed[t['id']],gate=allowed[t['id']],stop=t.get('stop'),
                   context=P.context(p,t),subscribed=sorted(P.decisions(p,t)),resource=P.resource(t),
                   checks=t['checks'],probe=t['probe'],proof=t.get('proof'),pending=P.open_issues(p,t),
                   adopted=bool((r or x or {}).get('adoption')))
        out['business']='入口已验证' if t.get('proof') and t['proof']['status']=='PASS' else (
            '入口待验证' if t['probe'] else '已配置规则' if t['checks'] else '人工核对')
        facts=out['facts']
        if out.get('missingFiles'):facts['check']='failed'
        if p.get('assurance'):
            out['business']={'shape':'仅校验格式','manual':'需人工核对','probe':'验证实际入口','comparison':'按值比对'}[facts['coverage']]
            if out.get('requirements'):out['business']='逐项核对' if all(v['covered'] for v in out['requirements'].values()) else '缺少关联检查'
            if facts['check']=='failed':out['business']='核查未通过'
            elif facts['check']=='passed':out['business']+=' · 通过'
            elif facts['check']=='local':out['business']='已记录人工核对'
        if s=='RUNNING' and facts['heartbeat']!='fresh':out['state']='UNKNOWN'
        if r:out['result']={k:v for k,v in r.items() if k!='files'}
        out['level']='本机程序' if p['mode']=='quick' else 'L2 · 已观察本机进程' if t['process'] else 'L1 · 已领取' if t['turn'] else 'L0 · 已登记'
        if p.get('assurance'):
            out['level']='心跳有效' if facts['heartbeat']=='fresh' else '信号过期' if facts['heartbeat']=='stale' else '已领取，暂无心跳' if x else '已收文件' if r else '无运行信号'
        if s=='BLOCKED':
            out['gap']=classify(dict(terminal=True,receipt='PRESENT' if r else 'ABSENT',
                  handoff='ABSENT',verified='ABSENT'))
        remote=t.get('remote') or (t.get('stop') or {}).get('external')
        if remote:
            out['remote']={k:remote[k] for k in ('route','phase','issue','run','at')}
            out['level']='已撤权，等待停机证据' if t.get('stop') else '外部运行信号过期' if out['state']=='UNKNOWN' else remote['phase']
            if t.get('stop') and not remote.get('issue') and remote.get('creating'):
                out['remote']['unresolved']=remote['key']
                out['level']='建单结果未知，待找回工单'
            if out['stop']:out['stop']={k:v for k,v in out['stop'].items() if k!='external'}
        data['tasks'].append(out)
    return data

def seat_plan(p,office=None):
    """Controller assigns appearance at creation and after an approved staffing change."""
    p['seatAvatars']={a['id']:a['avatar'] for a in config(p,office)['agents']}


def config(p,office=None):
    presentation=office or {}
    overrides=presentation.get('seats',{})
    staff=[dict(id='lead',name='主控',post='项目负责人',zone='LEAD',avatar='bear',role='项目调度程序')]
    for t in p['tasks']:
        staff.append(dict(id=t['id'],name=t['name'],zone='TEAM',
                          role=('本机生成器' if p['mode']=='quick' else '开发席')+' · '+t['scope']))
    staff.append(dict(id='audit',name='监督',post='质量监督',zone='CHECK',avatar='penguin',role='规则与制品检查程序'))
    preferred={k:v['avatar'] for k,v in overrides.items() if 'avatar' in v}
    saved=p.get('seatAvatars',{})
    for row in staff:
        key=row['id']
        previous=saved.get(key,row.get('avatar'))
        row.pop('avatar',None)
        if previous and previous not in preferred.values():row['avatar']=previous
        row.update(overrides.get(key,{}))
    if len({row['name'] for row in staff})!=len(staff):raise ValueError('工位展示名不能重复')
    cfg=validate(dict(title=presentation.get('title','工作室'),sign=presentation.get('sign',p['name'] if len(p['name'])<=10 else 'ACP'),
                         lead='lead',source=dict(type='file'),agents=staff,staleMs=12000,pollMs=1000))
    for person in cfg['agents']:
        if person['id'] not in ('lead','audit') and not overrides.get(person['id'],{}).get('post'):
            person['post']=person['name'][:16]
        if person['id']=='lead' and (person.get('model') or person['name']!='主控' or 'codex' in person['role'].lower()):
            continue
        if overrides.get(person['id'],{}).get('program'):person['program']=True
        if person['id'] in ('lead','audit') or p['mode']=='quick':
            person['program']=True
            person.setdefault('script',{'lead':'acp.py','audit':'supervise.py'}.get(person['id'],'checklist.py'))
    return cfg

def room(p,office=None,messages=(),dispatch=None):
    ts=now()
    staff=[]
    def row(id,state='idle',text='',at=None,source='本机控制程序',model=''):
        a=dict(id=id,state=state,at=at or ts,source=source)
        if state=='waiting':a.update(waitingFor=text,waitKind='person')
        if state=='running':a.update(task=text,count=1)
        if model:a['model']=model
        staff.append(a)
    mode=p['mode']=='quick'
    gates=eligibility(p)
    if dispatch or p.get('dispatch'):
        for t in p['tasks']:
            if t['state']!='READY' or gates[t['id']]:continue
            gates[t['id']]=('等原调度器重新接入' if not dispatch else '等主控授权调度' if not dispatch['active'] else
                '方向存疑，等主控核实' if t['id'] in dispatch['held'] else dispatch['gates'][t['id']] or '等调度复核后开工')
    ready=[k for k,v in gates.items() if not v]
    spent=next((t for t in p['tasks'] if t['state'] in ('READY','BLOCKED') and not remaining(p,t)),None)
    held=next((t for t in p['tasks'] if t.get('stop') or t['state']=='BLOCKED'),None)
    dispute=next((k for k,d in p['decisions'].items() if d.get('dispute')),None)
    todo=next((t for t in p['tasks'] if t['state']=='SUBMITTED'),None)
    stage={'active':'协作开发','paused':'已暂停','review':'等你试用','recorded':'试用快照','accepted':'已接收','archived':'已终止'}[p['phase']]
    lead_task={'paused':'暂停了，等你恢复','review':'等你试用这一版'}.get(p['phase'],'')
    if todo and p['phase']=='active':lead_task='等你核对'+todo['name'][:6]+'的交付'
    if p['phase']=='active':
        if held:lead_task='等你核实'+held['name']+'的重试条件'
        if spent:lead_task=spent['name']+'已达上限，请复盘'
        if dispute:lead_task='等你裁决约定 '+dispute
    if not dispute and (p.get('preparing') or C.pending(p)):lead_task='等你确认开工任务书'
    cfg=config(p,office)
    chief=next(a for a in cfg['agents'] if a['id']=='lead')
    if not chief.get('program'):
        row('lead','unknown',source='主控尚未绑定运行会话')
    else:
        row('lead','waiting' if lead_task else 'idle',lead_task)
    for t in p['tasks']:
        x=t['lease']
        ds=P.decisions(p,t)
        if p['phase']=='archived':row(t['id'],'unknown',source='项目已终止')
        elif t.get('remote'):
            ext=t['remote']
            if ext['at'] and 0<=ts-ext['at']<=12000:
                row(t['id'],'running',t['task'],ext['at'],'外部服务报告运行中 · '+ext['route'])
            elif ext['at']:row(t['id'],'unknown',source='外部信号过期')
            else:row(t['id'],'waiting',ext['phase'],source='外部队列 · '+ext['route'])
        elif t['state']=='RUNNING':
            text='正在核对新版约定' if ds and not x.get('adoption') else t['task']
            row(t['id'],'running',text,x['at'],'本机执行线程' if mode else '接入端进程心跳 · 模型由执行端自报',x.get('model'))
        elif t['state']=='CLAIMED' and ds and not x.get('adoption'):
            row(t['id'],'waiting','等本席确认新版约定',source='等待明确采纳')
        elif t['state']=='SUBMITTED':
            text='改好了，等复验' if t.get('fix') else '已交回文件，等主控核对'
            if t['probe'] and not t.get('proof'):text='等主控验证实际使用结果'
            if (p.get('dispatch') or {}).get('reviewer'):
                verdict=(t.get('direction') or {}).get('verdict')
                if not verdict:text='已交回文件，等方向复核'
                elif verdict=='hold':text='方向存疑，等主控核实'
            if any(c['status']!='PASS' for c in t['result']['checks']) or (t.get('proof') or {}).get('status') in ('FAIL','UNKNOWN'):
                text='验收没通过，等主控核实'
            row(t['id'],'waiting',text,source='交付与验收记录')
        elif t['state'] in ('READY','BLOCKED') and p['phase']=='active' and gates[t['id']]:
            reason=gates[t['id']]
            if not remaining(p,t):reason='已试三次，等主控复盘'
            elif any(d.get('dispute') for d in ds.values()):reason='约定有异议，等主控裁决'
            elif reason.startswith('等待前置'):
                pending=[s['name'] for s in p['tasks'] if s['id'] in t['deps'] and s['state']!='ACCEPTED']
                reason='在等'+'、'.join(pending)[:18]+'通过核对'
            row(t['id'],'waiting',reason,source='调度条件')
        elif p.get('runner') and t['state']=='ACCEPTED' and (t.get('process') or {}).get('exit')==0:
            row(t['id'],'idle',source='本机执行结束，交付已核对')
        elif mode:row(t['id'],'idle',source='本机生成器')
        else:row(t['id'],'unknown',source='没有新鲜的执行信号')
    if dispatch and dispatch.get('activity'):
        row('audit','running',dispatch['activity'],source='本机调度器正在请求路由，模型身份未核实')
    else:row('audit')
    # Administrative notices stay visible in history without blocking the development queue.
    eventRows=[dict(e,play=e['type']!='message' or {e['src'],e['dst']}!={'lead','audit'})
               for e in p['events']]+list(reversed(messages))
    step='请先查看并核对'+todo['name']+'的文件。' if todo else '等待可执行的工位领取。' if ready else '等待工位交回可核对的结果。'
    if dispatch and not dispatch['active']:step='请在调度与方向复核中核对模型与权限。'
    if dispatch and dispatch['alert']:step=dispatch['alert']
    if held:step=held['name']+'被阻断，请主控核实停止和重试条件。'
    if spent:step=spent['name']+'已达执行上限，请主控复盘后拆分或终止。'
    if dispute:step='请主控裁决约定 '+dispute
    if todo and '未' in todo['reason']:step=todo['name']+'的验收未通过，请核实原因。'
    if not dispute and (p.get('preparing') or C.pending(p)):step='请确认需求、素材范围和验收标准。'
    detail=dict(active=step,archived='原计划已终止，保留记录供复盘。',paused='确认在途工作和预算后再继续。',review='请下载候选，复查正常操作和反例。',recorded='外部试用快照仅供历史核对，无当前发布许可。',accepted='已记录本机试用意见，未自动发布。')
    project=dict(at=ts,stage=stage,summary=p['goal'][:120],next=detail[p['phase']],source='ACP 项目台账',
                 done='已核对 '+str(sum(t['state']=='ACCEPTED' for t in p['tasks']))+' 项交付。')
    data=snapshot(dict(version=1,agents=staff,events=eventRows,project=project),cfg,ts)
    # This ratio describes verified assignments only, never the release phase.
    if data['project'] and p['tasks']:
        data['project'].update(reviewed=sum(t['state']=='ACCEPTED' for t in p['tasks']),planned=len(p['tasks']))
    submitted={t['id']:model_name(t.get('submittedModel')) for t in p['tasks']
               if t['result'] and t['state'] in ('SUBMITTED','ACCEPTED') and t['result']['turn']==t['turn']}
    for a in data['agents']:
        last=submitted.get(a['id'])
        if last and a['state'] in ('waiting','idle'):a['lastModel']=last
    return data
