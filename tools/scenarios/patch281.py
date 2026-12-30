"""ACP 2.8.3 双向对照。只执行已核对文本的内置演示和本文件的验证器，不调用供应商。"""
import json, sys, tempfile, os, subprocess, runpy, time
from pathlib import Path
from decimal import Decimal
from unittest.mock import patch

APP=Path(sys.argv[1]).resolve()
if not __debug__ or (APP/'VERSION').read_text().strip()!='2.8.3':
    raise SystemExit("请用 2.8.3 源码目录并启用断言")
def show(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True)
def load(path):
    return json.loads(path.read_text(encoding='utf8'))

def main(base):
    app=APP
    root=app.parent
    os.environ['HOME']=str(base)
    sys.argv=['regression.py',str(app),str(base/'fixtures')]
    tools=runpy.run_path(str(root/'tools/scenarios/regression.py'))
    from src import engine as E, external as X, dispatch as D
    from src.build import bundle, digest, sha
    from adapters import verification
    from adapters.project import Profile
    from examples.paperclip_trial import generate
    from integrations.paperclip.driver import Driver
    import audit, acp
    uid, criteria = tools['uid'], tools['criteria']
    report = {'version':'2.8.3','inventory':sha((app/'SHA256SUMS').read_bytes()),'external':'synthetic','paidCalls':0}
    def frozen(profile,code=b''):
        p=E.plan(Profile(profile,sha(code) if code else '').spec)
        E.C.freeze(p,criteria(p),E.now())
        return p
    def audit_package(p):
        raw=bundle(p,None)
        assert p['candidate']==sha(raw)
        audit.verify_bytes(raw,sha(raw),origin=p['origin'],machine=True,baseline=digest(p['baseline']),
                           backend=digest(p['backend']) if p.get('backend') else None)
        return p['phase']=='review'
    def single(raw, requirements, checks, payload, code=b''):
        t=tools['task']('a',checks)
        t['probe']=bool(code)
        s=tools['project']([t],requirements,raw)
        path=base/'local.json'
        path.write_text(show(dict(schema=1,key='local',project=s)),encoding='utf8')
        try:p=frozen(path,code)
        except ValueError as ex:
            return dict(candidateAndMachineAudit=False,stage='freeze',reason=str(ex))
        item=p['tasks'][0]
        job=E.claim(p,item)
        if job['decisions']:E.adopt(p,item,job)
        E.receive(p,item,job,{'a/data.json':payload},'提交测试')
        result={}
        if code:
            item['proof']=verification.verify(p,item,code)
            result.update({k:item['proof'].get(k) for k in ('status','missingArtifact')})
        try:
            E.approve(p,item,item['seal'])
            result['candidateAndMachineAudit']=audit_package(p)
        except ValueError as ex:
            result.update(candidateAndMachineAudit=False,reason=str(ex))
        return result

    # A. 保留发布演示的配置及业务程序，仅在回执形成之前移除一个文件。
    sample=base/'trial'
    generate(sample,'http://127.0.0.1:1',uid(10),uid(20),'test',uid(30),uid(40),True)
    policy=Driver(sample/'connection.json').policy
    def trial(mode,change):
        spec=Profile(sample/'profile.json').spec
        spec['decisions'][0]['value']=mode
        p=E.plan(spec)
        X.bind(p,policy,'sample')
        E.C.freeze(p,criteria(p),E.now())
        for i,t in enumerate(p['tasks']):
            k=t['id']
            route=policy['pool']['tasks'][k]['allow'][0]
            key=X.reserve(p,k,route,set(policy['actors']),X.Live(p,X.ancestors(p,t['deps']),time.monotonic()))
            x=t['remote']
            x['sent']=True
            reply=json.loads(subprocess.check_output([sys.executable,'-IB',str(app/'examples/sample_worker.py')],
                             input=show(x['job']).encode(),cwd=base,env={'PATH':os.environ['PATH']},timeout=5))
            if k=='view':
                module='view/label.mjs'
                files=reply['files']
                if change=='omit':del files[module]
                if change=='export':files[module]=files[module].replace('export ','')
                if change=='wrong':files[module]=files[module].replace('row.sampledAt','row.source')
                if change=='constant':files[module]="export const label = row => 'alpha · 2000';"
                if change=='unit':files['view/unit.txt']='unknown'
            ob=tools['observation'](x,reply['files'],policy['actors'][route],run=200+i)
            ob['receipt']=uid(300+i)
            ob['issue']=ob['delivery']['issue']=uid(400+i)
            ob['delivery'].update(reply)
            X.observe(p,t,key,ob)
            try:E.approve(p,t,t['seal'],live=X.Live(p,X.selection(p,k),time.monotonic()))
            except ValueError as err:
                assert change and k=='view' and not p.get('candidate')
                return dict(mode=mode,change=change,candidateAndMachineAudit=False,reason=str(err))
        outputs=E.task_of(p,'view')['result']['files']
        assert not change and audit_package(p)
        # No general-purpose execution of submissions. Reconstruct the trusted
        # demo independently and run only if its full bytes match.
        render='row.sampledAt' if mode=='local_string' else 'new Date(row.sampledAt).toISOString()'
        trusted="export const label = row => row.source+' · '+"+render+";\n"
        assert outputs[module]==trusted and outputs['view/unit.txt']==mode
        sample_rows=[dict(source='alpha',sampledAt='10:30' if mode=='local_string' else 0),
                     dict(source='beta',sampledAt='21:47' if mode=='local_string' else 1704067200123)]
        gold=['alpha · 10:30','beta · 21:47'] if mode=='local_string' else [
              'alpha · 1970-01-01T00:00:00.000Z','beta · 2024-01-01T00:00:00.123Z']
        js=outputs[module]+'console.log(JSON.stringify('+show(sample_rows)+'.map(label)))'
        answer=json.loads(subprocess.check_output(['node','--input-type=module'],cwd=base,
                        input=js.encode(),env={'PATH':os.environ['PATH']},timeout=5))
        assert answer==gold
        return dict(mode=mode,change=change,candidateAndMachineAudit=True,rendered=answer)
    report['A_sample']=[trial(mode,change) for mode in ['local_string','unix_ms']
                        for change in ['','omit','export','wrong','constant','unit']]
    # B. 只有禁止性约定。比较未生成所需数据、违反禁键，以及正向规则补齐后的同一空输出。
    ban=dict(kind='forbidKey',id='privacy',value='rawLog',readers=['a'],scopeReason='全部交付 JSON')
    origin='必须输出 status 为 ok 的业务记录，禁止 rawLog。'
    eq=tools['rule']('a','status',equals='ok')
    report['B_negativeOnly']=[dict(input=body,positiveRule=bool(rules),**single(origin,[ban],rules,body))
            for body,rules in [('{}',[]),('{"rawLog":"x"}',[]),('{}',[eq]),('{"status":"ok"}',[eq])]]

    # C. 宿主验证器只读文件数量或缺件时抛异常。未执行候选里的任何内容。
    script="""import json,sys
j=json.load(sys.stdin)
%s
print(json.dumps(dict(binding=j['binding'], cases={k:dict(expected=k,actual=k) for k in ('positive','negative','changed')})))
"""
    report['C_verifier']={}
    for label,line in [('blind','pass'),('missing_exception',"j['files']['a/data.json']"),('only_presence',"if not j['files']: sys.exit(2)")]:
        report['C_verifier'][label]=single('状态必须为 ok 且输出数值 42',[],[eq],
            '{"status":"ok","amount":0}',(script%line).encode())

    # D. 用原始 JSON 数字文字写配置，以 Decimal 读取原文为独立判据。
    exact='100000000000000.01'
    path=base/'number.json'
    rule=dict(file='a/data.json',keys=['amount'],type='number',equals='REPLACE')
    s=tools['project']([tools['task']('a',[rule])],[],'金额必须精确等于 '+exact)
    path.write_text(show(dict(schema=1,key='amount',project=s)).replace('"REPLACE"',exact),encoding='utf8')
    expected=json.loads(path.read_text(encoding='utf8'),parse_float=Decimal)['project']['tasks'][0]['checks'][0]['equals']
    report['D_precision']=[]
    for actual in [exact,'100000000000000.02']:
        p=frozen(path)
        t=p['tasks'][0]
        E.receive(p,t,E.claim(p,t),{'a/data.json':'{"amount":'+actual+'}'},'数值对照')
        try:
            E.approve(p,t,t['seal'])
            passed=audit_package(p)
        except ValueError:passed=False
        report['D_precision'].append(dict(expected=str(expected),loaded=str(t['checks'][0]['equals']),
                actual=actual,decimalEqual=Decimal(actual)==expected,candidateAndMachineAudit=passed))

    # E. 数量优先的边界。高优先任务 a 同时与 b 共用 owner、与 c 共用 resource。
    tasks=[tools['task'](k,[]) for k in 'abc']
    tasks[0].update(assignee='worker',resource='gpu')
    tasks[1].update(assignee='worker')
    tasks[2].update(resource='gpu')
    spec=tools['project'](tasks,[])
    plan=E.plan(dict(spec,mode='custom'))
    pool=tools['config'](spec)['pool']
    pool['tasks']['a']['priority']=9
    D.validate(pool,'study',list('abc'))
    report['E_priority']={str(n):[row['task'] for row in D.select(plan,pool,set('abc'),n,set(),dict.fromkeys('abc',''))['picks']] for n in [1,2]}
    # F. 同一份工单及成功回执，改变投影或接入前提，记录两个核验器的行为和读次数。
    pc,raw,x,ob,cfg=tools['specimen'](dict(unit='unix_ms'),
                    [tools['rule']('a','unit',decision='time')],[tools['dec']('time','unix_ms','a')])
    result=pc['tasks'][0]['result']
    conf=base/'connection.json'
    conf.write_text(show(cfg),encoding='utf8')
    package=base/'proof.zip'
    package.write_bytes(raw)
    R=tools['R']
    def compare(label):
        class Replay(tools['Replay']):
            def call(self,path):
                data=super().call(path)
                if path.endswith('/execution'):
                    data.update(agentId=self.actor,recoveryAction=None)
                    if label=='conflictingActor':data['agentId']=uid(701)
                    if label=='recovery':data['recoveryAction']={'id':uid(702)}
                if label=='pausedProject' and path.startswith('/projects/'):data['pausedAt']='2026-01-01T00:00:00Z'
                if label=='pausedAgent' and path.endswith('/agents'):data[0]['status']='paused'
                if label=='retryFlagInList' and path.endswith('/runs'):
                    data=[dict(r,taskRetryRequestId=uid(707)) for r in data]
                return data
        server=Replay(x,ob,cfg)
        d=Driver(conf)
        d.api.call=server.call
        try:canStart='a' in d.discover()
        except ValueError:canStart=False
        server.paths.clear()
        try:
            d.confirm(result['external'],result)
            current=True
        except ValueError:current=False
        calls=len(server.paths)
        server.paths.clear()
        with patch.object(R.urllib.request,'build_opener',return_value=server):
            try:
                R.verify(conf,package,sha(raw),digest(pc['backend']))
                separate=True
            except ValueError:separate=False
        return dict(discoveryEligible=canStart,driverConfirm=current,independentReconcile=separate,
                    confirmReads=calls,reconcileReads=len(server.paths))
    report['F_projections']={label:compare(label) for label in (
          'normal','recovery','pausedProject','pausedAgent','conflictingActor','retryFlagInList')}

    # G. 真实本地 SQLite 与命令层，远端使用交付包的 Sim。改变发生在第 1 或第 2 次成功读取后。
    def race(after):
        temp=base/('race'+str(after))
        temp.mkdir()
        s=tools['project']([tools['task']('a',[tools['rule']('a','version',equals='v1')])],[])
        profile=temp/'profile.json'
        profile.write_text(show(dict(schema=1,key='study',project=s)),encoding='utf8')
        config=temp/'config.json'
        config.write_text(show(tools['config'](s)),encoding='utf8')
        app=acp.Studio(temp/'data',profile=profile)
        sim=tools['Sim'](Driver(config).policy)
        sim.lost_assignment=sim.lost_create=False
        b=tools['Bridge'](app,sim)
        def op(name,**kw):return app.command(dict(action=name,rev=b.read()['rev'],project=b.pid,**kw))
        def task():return b.read()['tasks'][0]
        try:
            b.tick()
            op('freeze',**criteria(b.read()))
            b.tick()
            op('authorizeBackend',approved=True,ticket=X.pin(b.read()))
            for i in range(4):b.tick()
            x=task()['remote']
            sim.finished(x,{'a/data.json':'{"version":"v1"}'})
            b.tick()
            op('approve',id='a',seal=task()['seal'])
            h=b.read()['candidate']
            assert op('download',candidate=h)
            original=sim.confirm
            completed=0
            def confirm(ev,r):
                nonlocal completed
                original(ev,r)
                completed+=1
                if completed==after:
                    sim.work[x['key']].update(run=uid(9011),success=False)
            sim.confirm=confirm
            error=None
            try:op('accept',candidate=h,tried=True,positive='试验正例',negative='试验反例')
            except ValueError as ex:error=str(ex)
            current=b.read()
            assert current['phase']==('review' if after in (1,2) else 'recorded')
            note=current.get('review') or {}
            if after in (1,2):assert error and not note
            else:
                assert not error and note['publicationAuthorized'] is False and note['scope']=='observed_only'
                assert note['checkRevision']+1==current['rev'] and note['candidate']==h
                assert sha(op('download',candidate=h))==h
                from supervise import check
                assert not check(app.store.path,b.pid)['issues']
                assert E.W.catalog(app.store,'','',0)
            return dict(changeAfterRead=after,phase=current['phase'],completedReads=completed,error=error,
                        publicationAuthorized=note.get('publicationAuthorized',False),
                        remoteChanged=sim.work[x['key']]['run']==uid(9011))
        finally:
            b.shutdown()
            app.slots.close()
            app.pool.shutdown()
    report['G_finalRead']=[race(n) for n in (0,1,2,3)]

    # H. 独立参考解。根据随机的有向无环图预计算后代，用笛卡尔积检查可行性与最优分数，不依赖同分排序。
    from random import Random
    from itertools import product
    rng=Random(280)
    mismatch=0
    for _ in range(1000):
        jobs=[]
        for j in range(rng.randint(1,8)):
            jobs.append(dict(id=str(j),owner=str(rng.randrange(4)),resource=str(rng.randrange(5)),turn=0,
                    deps=[a['id'] for a in jobs if rng.random()<.22]))
        reach={}
        for job in jobs[::-1]:
            k=job['id']
            reach[k]={k}.union(*(reach[c['id']] for c in jobs if k in c['deps']))
        routes=[dict(id=str(i),lane=str(rng.randrange(5)),model='demo',
                skills={s:rng.randint(1,5) for s in 'xyz' if rng.random()<.84}) for i in range(rng.randint(1,8))]
        jobMap={j['id']:j for j in jobs}
        pool={'routes':routes,'tasks':{k:dict(allow=[r['id'] for r in routes if rng.random()<.8] or ['0'],
                skills=list('xyz'[:rng.randint(1,3)]),priority=rng.randrange(10)) for k in jobMap}}
        free=rng.randrange(3)
        busy={str(rng.randrange(5))}
        live={r['id'] for r in routes if rng.random()<.88}
        gates={k:('blocked' if rng.random()<.2 else '') for k in jobMap}
        edges={}
        for k,row in pool['tasks'].items():
            for r in routes:
                rid=r['id']
                if gates[k] or r['lane'] in busy or rid not in live or rid not in row['allow']:continue
                levels=[r['skills'].get(s,0) for s in row['skills']]
                if all(levels):
                    edges[k,rid]=((jobMap[k]['owner'],jobMap[k]['resource'],r['lane']),
                                   (1,row['priority'],sum(levels)*100//len(levels),len(reach[k])))
        scores={}
        for choice in product([None,*edges],repeat=free):
            used=tuple(j for j in choice if j is not None)
            if any(len(set(group))<len(used) for group in zip(*(edges[j][0] for j in used))):continue
            scores[used]=tuple(map(sum,zip(*(edges[j][1] for j in used)))) if used else (0,0,0,0)
        actual=D.select({'tasks':jobs},pool,live,free,busy,gates)['picks']
        chosen=tuple((v['task'],v['route']) for v in actual)
        mismatch+=scores.get(chosen)!=max(scores.values())
    report['H_select']={'seed':280,'cases':1000,'mismatches':mismatch,'scope':'select after eligibility, synthetic graphs'}
    assert [v['candidateAndMachineAudit'] for v in report['B_negativeOnly']]==[False,False,False,True]
    assert [v['status'] for v in report['C_verifier'].values()]==['FAIL','UNKNOWN','UNKNOWN']
    assert not any(v['candidateAndMachineAudit'] for v in report['C_verifier'].values())
    assert all(x['loaded']==exact and x['decimalEqual']==x['candidateAndMachineAudit'] for x in report['D_precision'])
    for name,x in report['F_projections'].items():
        assert x['driverConfirm']==x['independentReconcile']==(name=='normal'),(name,x)
    assert mismatch==0
    return report

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='acp28check-') as tmp:
        results=main(Path(tmp))
    print(json.dumps(results,ensure_ascii=False,indent=2))
