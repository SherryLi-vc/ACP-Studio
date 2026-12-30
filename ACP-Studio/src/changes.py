"""Revision-bound, previewable changes. The caller owns the transaction."""
from copy import deepcopy
from . import policy as P
from .build import need,digest

def preview(p,patch,at):
    from . import engine as E
    need(p['mode']=='custom' and p['phase'] in ('active','review'),'仅可调整未接收的自定义项目')
    need(type(patch) is dict and patch and set(patch)<={'decision','edits','add','recheck','resolve'},'计划变更字段无效')
    q=deepcopy(p)
    seeds=set()
    added=[]
    for key in ('edits','add','recheck'):
        need(type(patch.get(key,[])) is list and len(patch.get(key,[]))<=8,'变更范围无效')
    for row in patch.get('add',[]):
        need(type(row) is dict and {'id','name','task'}<=row.keys()<={'id','name','task','scope','deps','resource','probe','checks','assignee','requiredFiles','inspectionReason','targets'},'新增任务字段无效')
        entry=E.plan(dict(name=p['name'],mode='custom',goal=p['goal'],accept=p['accept'],avoid=p['avoid'],
                          tasks=[{k:row[k] for k in ('id','name','task','scope','assignee') if k in row}]))['tasks'][0]
        entry.update({k:row[k] for k in ('deps','resource','checks','probe','requiredFiles','inspectionReason','targets') if k in row})
        q['tasks'].append(entry)
        q['cap']+=3
        added.append(entry['id'])
        seeds.add(entry['id'])
    need(len(q['tasks'])<=8,'最多八个任务')
    seen=set()
    for edit in patch.get('edits',[]):
        need(type(edit) is dict and {'id'}<edit.keys()<={'id','task','deps','resource','addChecks','requireProbe','assignee','addRequiredFiles','addTargets'},'仅允许更改分工、资源或依赖')
        k=edit['id']
        need(k not in seen and k not in added,'变更项重复')
        t=E.task_of(q,k)
        old=deepcopy(t)
        if 'task' in edit:t['task']=E.line(edit['task'],100)
        if 'deps' in edit:t['deps']=edit['deps']
        if 'assignee' in edit:
            need(q.get('assurance'),'旧项目请使用新任务书另建阶段后调整执行人')
            t['owner']=E.C.actor(edit['assignee'])
        if 'resource' in edit:t['resource']=E.line(edit['resource'],48)
        if 'addTargets' in edit:
            more=edit['addTargets']
            need(type(more) is list and more,'请声明新要求')
            t['targets']=t.get('targets',[])+more
        if 'addRequiredFiles' in edit:
            extra=edit['addRequiredFiles']
            need(type(extra) is list and extra,'请指定新增的必要文件')
            t['requiredFiles']=t.get('requiredFiles',[])+extra
        if 'addChecks' in edit:
            more=edit['addChecks']
            need(type(more) is list and more and all(rule not in t['checks'] for rule in more),'检查条件重复或缺失')
            t['checks'].extend(more)
        if 'requireProbe' in edit:
            need(edit['requireProbe'] is True and q['verifier'],'需事先绑定验证器')
            t['probe']=True
        need(t!=old,'分工没有变化')
        seen.add(k)
        seeds.add(k)
    for field in ('id','scope','name','task'):
        values=[t[field].casefold() for t in q['tasks']]
        need(len(set(values))==len(values),'任务、人员或范围重复')
    if not p.get('assurance'):need(all(t['owner']==t['id'] for t in q['tasks']),'旧项目不支持替换执行人')
    E.dag(q)
    if 'decision' in patch:
        key=patch['decision']['id']
        dispute=p['decisions'].get(key,{}).get('dispute')
        need(not dispute or dispute==patch.get('resolve'),'请先关联待裁决的异议')
        seeds.update(P.decision(q,patch['decision'],at))
    P.validate(q)
    if 'resolve' in patch:
        request=next((r for r in q['requests'] if r['id']==patch['resolve'] and not r.get('resolved')),None)
        need(request and request['task'] in P.descendants(q,seeds),'提议失效或变更未覆盖提议席')
        need(request.get('kind')!='dispute' or request['decision']==patch.get('decision',{}).get('id'),'请先处理争议约定')
        request['resolved']=at
    affected=P.descendants(q,seeds)|P.descendants(p,seeds)
    again=patch.get('recheck',[])
    need(affected or again,'缺少调整内容')
    need(len(again)==len(set(again)) and not affected.intersection(again),'复验清单冲突')
    for k in again:
        t=E.task_of(q,k)
        need(t['state']=='ACCEPTED' and P.descendants(q,[k])=={k},'仅已核对的末端任务可单独复验')
    keep=[t['id'] for t in p['tasks'] if t['id'] not in affected and t['id'] not in again]
    holds=[]
    for t in q['tasks']:
        if t['id'] in affected:
            need(E.remaining(q,t)>0,'涉及已达上限的席位，请终止或另立计划')
            if t['lease'] or t.get('remote') or t.get('stop'):holds.append(t['id'])
        elif t['result']:
            r=t['result']
            need(t['seal']==digest(r) and r['hash']==E.validate_result(q,t,r['files'])
                 and r['spec']==E.spec(q,t) and set(r['inputs'])==set(t['deps']),'保留项依据已变化，请重新计划')
            for k,expected in r['inputs'].items():
                upstream=E.task_of(q,k)
                need(upstream['state']=='ACCEPTED' and upstream['result']['hash']==expected,'保留项上游已失效')
            if t['state']=='ACCEPTED':P.validate_result(q,t,r)
        elif t['lease'] or t.get('remote'):
            need((t['lease'] or t['remote'])['spec']==E.spec(q,t),'在途任务不符合新版依据')
    for t in q['tasks']:
        if t['probe']:need(q['verifier'],'未授权项目验收程序')
    summary=dict(rerun=sorted(affected-set(added)),add=added,keep=keep,recheck=again,
                 stop=holds,extraBudget=3*len(added),project=p['id'],version=p['version'],base=p['control'])
    if p.get('protocol'):
        from .requirements import references
        summary['references']=references(p)
        if 'decision' in patch:
            k=patch['decision']['id']
            before,after=p['decisions'].get(k,{}),q['decisions'][k]
            def fields(row):
                return {**row.get('intent',{}),**{f:row.get(f) for f in ('priority','kind','value','readers','source','owner','reviewer','rationale','scopeReason')}}
            old,new=fields(before),fields(after)
            summary['intentDiff']={n:dict(before=old.get(n),after=v) for n,v in new.items() if v!=old.get(n)}
        summary['preserved']={t['id']:dict(spec=E.spec(p,t),seal=t['seal'],
            inputs=(t['result'] or {}).get('inputs',{})) for t in p['tasks'] if t['id'] in keep}
        summary['scopeReview']=[k for k,d in q['decisions'].items() if d.get('kind')=='forbidKey' and
                                (k==patch.get('decision',{}).get('id') or added or any('deps' in e for e in patch.get('edits',[])))]
    summary['ticket']=digest([patch,summary])
    return q,summary

def patch_changes_existing(p,b):
    return b['patch'].get('decision',{}).get('id') in p['decisions']

def apply(p,b):
    from . import engine as E
    stamp=E.now()
    q,report=preview(p,b['patch'],stamp)
    need(report['ticket']==b.get('ticket') and b.get('approved') is True,'预览已变化或未确认')
    intent_changed=patch_changes_existing(p,b) and set(report.get('intentDiff',{})).intersection(
        ('objective','modality','object','exception','scope','idle','priority'))
    if report.get('references') or report.get('scopeReview') or intent_changed:
        need(b.get('scopeConfirmed') is True,'请核对禁令适用范围和疑似遗漏的依赖')
    why=E.line(b['reason'],200)
    changed=report['rerun']+report['add']
    for t in q['tasks']:
        if t['id'] in changed:
            old=E.task_of(p,t['id']) if t['id'] not in report['add'] else None
            E.reset(q,t,why)
            if old and (old['lease'] or old.get('remote')):
                t['stop'].update(owner=old['owner'],resource=P.resource(old))
            if old and (P.resource(t)!=P.resource(old) or t['owner']!=old['owner']):
                q['grants'].pop(t['id'],None)
        elif t['id'] in report['recheck']:
            t.pop('observation',None)
            t.pop('reviews',None)
            t.pop('release',None)
            t.pop('direction',None)
            t.update(state='SUBMITTED',reviewRev=p['rev']+1,reason='主控要求按原输入复核',proof=None)
    E.C.invalidate(q,changed)
    E.reopen(q)
    q['changes'].append(dict(at=stamp,reason=why,tasks=changed+report['recheck'],report=report,
                             patch=b['patch'],version=p['version']))
    E.history(q,'已调整分工。'+why,'lead','audit')
    for k in changed:
        E.history(q,'更新任务约定。'+why,'lead',k,'message')
    p.update(q)
    return report

