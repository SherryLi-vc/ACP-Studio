"""Public operations exercised against temporary projects. No production inputs."""
import io,json,tempfile,time,unittest,zipfile
from pathlib import Path
from unittest.mock import patch
import acp,audit,supervise
from tests import confirm,OBS
from src import engine as E
from adapters import studio

def task(k,deps=(),**kw):
    return dict(id=k,name=k,task='完成 '+k,deps=list(deps),**kw)
def governed(k,decision,deps=()):
    return task(k,deps,checks=[rule(k,'text',decision=decision)])
def rule(k,kind='integer',**kw):
    return dict(file=k+'/data.json',type=kind,**kw)

class Governance(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
    def make(self,*rows,runner='',verifier='',**kw):
        for k,v in [('runner',runner),('verifier',verifier)]:
            if v:(self.root/k).write_text(v,encoding='utf8')
        self.app=acp.Studio(self.root/'db',runner=self.root/'runner' if runner else None,
                           verifier=self.root/'verifier' if verifier else None)
        self.addCleanup(self.app.pool.shutdown)
        self.addCleanup(self.app.slots.close)
        self.s=self.app.store
        b=dict(action='create',mode='custom',name='试验',goal='检验协作',accept='输入一致',avoid='冲突不能通过',
               tasks=list(rows),runner=self.app.runner_id,verifier=self.app.verifier_id,**kw)
        self.pid=self.app.command(b)['id']
        confirm(self.app,self.pid)
    def p(self):return self.s.read(self.pid)
    def t(self,k):return E.task_of(self.p(),k)
    def op(self,action,**kw):
        kw.setdefault('rev',self.p()['rev'])
        if action=='approve':kw['observation']=OBS
        result=self.app.command(dict(action=action,project=self.pid,**kw))
        if action in ('revise','apply'):confirm(self.app,self.pid)
        return result
    def worker(self,b,op,**kw):
        return self.s.apply(self.pid,op,lambda p:E.agent(p,dict(b,action=op,**kw)))
    def take(self,k):
        card=self.op('grant',id=k)
        r=self.worker(card,'claim')
        return dict(card,token=r['token'],turn=r['turn'],context=r['context'])
    def give(self,k,data='1',job=None):
        self.worker(job or self.take(k),'submit',files={k+'/data.json':data},test='输出已生成')
    def approve(self,k,**kw):self.op('approve',id=k,seal=self.t(k)['seal'],**kw)
    def back(self,k,reason):self.op('return',id=k,seal=self.t(k)['seal'],reason=reason)
    def change(self,**patch):
        v=self.op('preview',patch=patch)
        return self.op('apply',approved=True,patch=patch,ticket=v['ticket'],reason='调整兼容性')
    def wait(self,k,state):
        for _ in range(500):
            if self.t(k)['state']==state:return self.t(k)
            time.sleep(.02)
        self.fail('状态超时 '+state)
    def archive(self):
        data=self.op('download',candidate=self.p()['candidate'])
        audit.verify_bytes(data,self.p()['candidate'])
        self.assertFalse(supervise.check(self.s.path,self.pid)['issues'])
        with zipfile.ZipFile(io.BytesIO(data)) as z:return {n:z.read(n) for n in z.namelist()}

    def test_f1_overlapping_returns(self):
        self.make(task('a'),task('b',['a']))
        self.give('a');self.approve('a')
        self.give('b');self.back('b','补单位')
        self.back('a','补字段')
        self.give('a','2');self.approve('a',evidence='已验证新字段')
        job=self.take('b')
        self.assertEqual(self.worker(job,'sync')['pending'][0]['reason'],'补单位')
        with self.assertRaises(ValueError):self.give('b','1',job)
        self.give('b','2',job)
        with self.assertRaises(ValueError):self.approve('b')
        self.approve('b',evidence='单位已显示')
        plan=json.loads(self.archive()['_acp/plan.json'])
        self.assertEqual(len(plan['issues']),2)
        self.assertTrue(all(i['state']=='CLOSED' for i in plan['issues']))

    def test_all_open_repairs_require_separate_evidence(self):
        self.make(task('a'))
        self.give('a');self.back('a','第一处')
        self.give('a','2');self.back('a','第二处')
        j=self.take('a')
        with self.assertRaises(ValueError):self.give('a','1',j)
        self.give('a','3',j)
        with self.assertRaises(ValueError):self.approve('a',evidence='只写了一项')
        self.approve('a',evidence={i['id']:i['reason']+'合格' for i in self.p()['issues']})
        self.archive()

    def test_revise_cannot_erase_obligations(self):
        self.make(task('a'))
        self.give('a');self.back('a','原要求')
        k=self.p()['issues'][0]['id']
        with self.assertRaises(ValueError):self.op('supersede',id='a',issue=k,reason='跳过')
        self.op('revise',goal='改变目标',accept='交付',avoid='不一致')
        self.assertEqual(self.t('a')['fix']['id'],k)
        self.op('supersede',id='a',issue=k,reason='新版不再需要此字段')
        self.give('a');self.approve('a');self.archive()

    def test_f2_contract_and_exact_consumption(self):
        self.make(task('a',checks=[rule('a',equals=1234)]),
                  task('b',['a'],checks=[rule('b','number',source={'file':'a/data.json'},ratio=[1,100])]))
        self.give('a','12.34')
        with self.assertRaises(ValueError):self.approve('a')
        with self.assertRaises(ValueError):self.take('b')
        self.back('a','须为整数')
        self.give('a','1234');self.approve('a',evidence='整数已核对')
        self.give('b','1234.00')
        with self.assertRaises(ValueError):self.approve('b')
        self.back('b','单位未转换')
        self.give('b','12.34');self.approve('b',evidence='转换已核对')
        self.archive()

    def test_missing_or_ambiguous_evidence_is_not_pass(self):
        for body in ('{}','{"n":true}','{"n":1,"n":1}','{"n":1e9999999}','{"n":NaN}','bad'):
            self.make(task('a',checks=[rule('a',keys=['n'],equals=1)]))
            self.give('a',body)
            with self.assertRaises(ValueError):self.approve('a')

    def test_f3_shared_decision_and_restart(self):
        d=dict(id='zone',readers=['a','b'],value='UTC')
        self.make(governed('a','zone'),governed('b','zone'),governed('c','zone',['a','b']),task('d'),decisions=[d])
        self.give('d');self.approve('d')
        old=self.take('b')
        self.worker(old,'adopt')
        self.worker(old,'pulse')
        plan=self.change(decision=dict(d,value='UTC+8'))
        self.assertEqual(plan['keep'],['d'])
        self.assertEqual(plan['rerun'],['a','b','c'])
        self.s=E.Store(self.s.path)
        self.assertEqual(self.worker(old,'sync',cursor=999)['decisions']['zone']['version'],2)
        self.assertEqual(len(self.worker(old,'sync')['updates']),1)
        with self.assertRaises(ValueError):self.worker(old,'pulse')
        with self.assertRaises(ValueError):self.give('b','old',old)
        self.op('retry',id='b',stopped=True,stopEvidence='旧环境已关闭')
        for k in 'abc':
            current=self.take(k)
            with self.assertRaises(ValueError):self.worker(current,'adopt',context=old['context'])
            with self.assertRaises(ValueError):self.give(k,'current',current)
            self.worker(current,'adopt')
            self.give(k,'UTC+8',current);self.approve(k)
        self.archive()

    def test_decision_value_must_match_even_after_adoption(self):
        d=dict(id='format',value='v2',readers=['a'])
        self.make(task('a',checks=[rule('a','string',decision='format')]),decisions=[d])
        j=self.take('a');self.worker(j,'adopt');self.give('a','"v1"',j)
        with self.assertRaises(ValueError):self.approve('a')

    def test_disagreement_blocks_only_affected(self):
        d=dict(id='zone',value='UTC',readers=['a','b'])
        self.make(governed('a','zone'),governed('b','zone'),task('c'),decisions=[d])
        j=self.take('a')
        x=self.worker(j,'dispute',decision='zone',reason='请核实时间')
        with self.assertRaises(ValueError):self.take('b')
        self.give('c');self.approve('c')
        self.assertIn('裁决',studio.room(self.p())['project']['next'])
        self.change(decision=d,resolve=x['id'])
        self.assertTrue(self.take('b'))
        self.assertFalse(studio.public(self.p())['requests'])

    def test_f4_no_redispatch_until_stopped(self):
        self.make(task('a'),task('b',['a'],resource='writer'),task('c',resource='writer'))
        self.give('a');self.approve('a')
        j=self.take('b');self.worker(j,'pulse')
        self.back('a','改上游')
        self.give('a','2');self.approve('a',evidence='已核对')
        with self.assertRaises(ValueError):self.worker(j,'claim')
        with self.assertRaises(ValueError):self.take('c')
        with self.assertRaises(ValueError):self.op('retry',id='b',stopped=True)
        self.op('retry',id='b',stopped=True,stopEvidence='已回收宿主写权限')
        self.assertEqual(self.take('b')['turn'],2)

    def test_f5_real_retry(self):
        code="""import sys,os,json
from pathlib import Path
job=json.load(sys.stdin)
if job['turn']==1:sys.exit(7)
Path('pid.txt').write_text(str(os.getpid()))
"""
        self.make(task('a'),runner=code)
        old=self.wait('a','BLOCKED')['process']
        self.op('retry',id='a',stopped=True)
        now=self.wait('a','SUBMITTED')['result']
        self.assertNotEqual(now['process']['pid'],old['pid'])
        self.assertEqual(now['process']['pid'],int(now['files']['a/pid.txt']))
        self.assertEqual(now['process']['turn'],2)
        self.approve('a');self.archive()

    def test_f6_heartbeat_is_not_a_plan_change(self):
        self.make(task('a'),task('b'))
        self.give('a')
        j=self.take('b');rev=self.p()['rev']
        self.worker(j,'pulse')
        self.approve('a',rev=rev)
        with self.assertRaises(ValueError):self.op('pause',rev=rev)

    def test_f7_budget_and_display(self):
        self.make(task('a'))
        for n in range(3):
            self.give('a',str(n));self.back('a','错误'+str(n))
        self.assertFalse(studio.public(self.p())['tasks'][0]['ready'])
        self.assertIn('上限',studio.room(self.p())['project']['next'])
        with self.assertRaises(ValueError):self.take('a')
        self.op('archive',reason='另立拆分计划',stopped=True)
        self.assertEqual(studio.room(self.p())['project']['stage'],'已终止')
        with self.assertRaises(ValueError):self.op('grant',id='a')

    def test_f8_local_replan_and_replay(self):
        self.make(task('a'),task('b',['a']),task('c'))
        self.give('c');self.approve('c')
        old=self.t('c')
        patch=dict(edits=[dict(id='a',task='调整接口')])
        plan=self.op('preview',patch=patch)
        self.assertEqual(plan['keep'],['c'])
        self.assertEqual(plan['rerun'],['a','b'])
        cmd=dict(approved=True,ticket=plan['ticket'],patch=patch,reason='需求变化')
        self.op('apply',**cmd)
        rev=self.p()['rev']
        self.op('apply',**cmd)
        self.assertEqual(rev,self.p()['rev'])
        self.assertEqual(self.t('c'),old)
        self.give('a');self.approve('a');self.give('b');self.approve('b')
        self.change(recheck=['c'])
        self.assertEqual(self.t('c')['turn'],1)
        self.approve('c');self.archive()

    def test_stale_preview_unapproved_and_invalid_graph(self):
        self.make(task('a'),task('b',['a']))
        for bad in [dict(edits=[dict(id='a',deps=['b'])]),dict(edits=[dict(id='a',deps=['absent'])]),
                    dict(add=[task('other',scope='b')]),dict(edits=[dict(id='a',checks=[])])]:
            with self.assertRaises(ValueError):self.op('preview',patch=bad)
        patch=dict(add=[task('extra',['b'])])
        plan=self.op('preview',patch=patch)
        with self.assertRaises(ValueError):self.op('apply',patch=patch,ticket=plan['ticket'],approved=False)
        self.op('grant',id='a')
        with self.assertRaises(ValueError):self.op('apply',patch=patch,ticket=plan['ticket'],approved=True,reason='过期')
        self.change(**patch)
        self.assertEqual(self.p()['cap'],9)
        self.assertEqual(self.t('extra')['deps'],['b'])


    def test_tamper_repacked_receipts_and_ledger(self):
        self.make(task('a',checks=[rule('a',equals=2)]))
        self.give('a');self.back('a','更正')
        self.give('a','2');self.approve('a',evidence='已更正')
        files=self.archive()
        for defect in ('issue','rules','context'):
            altered=files.copy()
            plan=json.loads(altered['_acp/plan.json'])
            r=json.loads(altered['_acp/a.json'])
            if defect=='issue':
                plan['issues']=[]
                plan['fixes']={}
                r['repairs']=[]
            if defect=='rules':
                altered['a/data.json']=b'3'
                r['paths']['a/data.json']=audit.h(b'3')
                r['hash']=audit.fingerprint(r['paths'])
                plan['fixes']['a']['new']=r['hash']
                plan['issues'][0]['new']=r['hash']
            if defect=='context':r['context']='0'*64
            plan['tasks'][0]['seal']=audit.fingerprint(dict(r,files={'a/data.json':altered['a/data.json'].decode()}))
            altered['_acp/a.json']=audit.canonical(r)
            altered['_acp/plan.json']=audit.canonical(plan)
            altered.pop('_acp/manifest.json')
            altered['_acp/manifest.json']=audit.canonical({k:audit.h(v) for k,v in altered.items()})
            out=io.BytesIO()
            with zipfile.ZipFile(out,'w') as z:
                for k,b in altered.items():
                    item=zipfile.ZipInfo(k);item.external_attr=0o100644<<16
                    z.writestr(item,b)
            raw=out.getvalue()
            with self.assertRaises(ValueError):audit.verify_bytes(raw,audit.h(raw))
        self.s.apply(self.pid,'test',lambda p:p.update(openings=[],issues=[]))
        self.assertIn('历史与返修或进程清单不符',supervise.check(self.s.path,self.pid)['issues'])

    def test_verifier_refuses_missing_replay_failure_and_race(self):
        for program,expect in [('print("{}")','UNKNOWN'),('raise SystemExit(1)','UNKNOWN'),
                               ("""import json,sys
x=json.load(sys.stdin)
print(json.dumps(dict(binding=x['binding'], cases={k:dict(expected=k,actual='wrong') for k in ['positive','negative','changed']})))""",'FAIL')]:
            self.make(task('a',probe=True),verifier=program)
            self.give('a')
            with self.assertRaises(ValueError):self.approve('a')
            response=self.op('verify',id='a',seal=self.t('a')['seal'])
            self.assertEqual(response['status'],expect)
            with self.assertRaises(ValueError):self.approve('a')
        def interrupted(*args):
            self.back('a','改版')
            return dict(seal=seal,status='PASS')
        seal=self.t('a')['seal']
        with patch.object(acp.verification,'verify',interrupted):
            with self.assertRaises(ValueError):self.op('verify',id='a',seal=seal)
        self.assertFalse(self.t('a')['proof'])

    def test_control_fence_and_unrelated_delivery(self):
        self.make(task('a'),task('b'))
        self.give('a');before=self.p()['rev']
        self.give('b')
        self.approve('a',rev=before)
        stale=self.p()['rev']
        self.op('pause');self.op('resume')
        with self.assertRaises(ValueError):self.approve('b',rev=stale)
        self.approve('b');self.archive()

    def test_legacy_db_refused_without_mutation(self):
        import sqlite3
        x=self.root/'db'
        x.mkdir()
        path=x/'studio.sqlite'
        db=sqlite3.connect(path)
        db.execute("CREATE TABLE projects (body BLOB)")
        db.execute("INSERT INTO projects VALUES ('{}')")
        db.commit();db.close()
        before=path.read_bytes()
        with self.assertRaisesRegex(ValueError,'旧版'):acp.Studio(x)
        self.assertEqual(path.read_bytes(),before)

    def test_cross_project_context_and_new_checks(self):
        d=dict(id='shared',value='one',readers=['a'])
        self.make(governed('a','shared'),decisions=[d])
        orig=self.take('a')
        self.make(governed('a','shared'),decisions=[d])
        self.change(edits=[dict(id='a',addChecks=[rule('a',equals=2)])])
        job=self.take('a')
        with self.assertRaises(ValueError):self.worker(job,'adopt',context=orig['context'])
        self.worker(job,'adopt')
        self.give('a','1',job)
        with self.assertRaises(ValueError):self.approve('a')

    def test_reassigned_resource_and_parallel_limit(self):
        self.make(task('a'),task('b'),parallel=1)
        card=self.op('grant',id='a')
        self.change(edits=[dict(id='a',resource='new')])
        with self.assertRaises(ValueError):self.worker(card,'claim')
        self.take('a')
        with self.assertRaises(ValueError):self.take('b')

    def test_runner_must_confirm_decisions(self):
        code="""from pathlib import Path
Path('data.txt').write_text('ok')
"""
        self.make(governed('a','key'),runner=code,decisions=[dict(id='key',value='new',readers=['a'])])
        self.wait('a','BLOCKED')
        self.assertFalse(self.t('a')['result'])

    def test_three_way_verifier_and_git_bytes(self):
        import shutil,subprocess
        from adapters.git_evidence import check
        program="""import json,sys
x=json.load(sys.stdin)
if x['files'].get('a/data.json')!='1':
    print(json.dumps(dict(binding=x['binding'],reject='INVALID_ARTIFACT' if x['files'] else 'MISSING_ARTIFACT')))
    sys.exit(0)
print(json.dumps(dict(binding=x['binding'],cases={k:dict(expected=k,actual=k) for k in ['positive','negative','changed']})))"""
        self.make(task('a',probe=True),verifier=program)
        self.give('a')
        r=self.t('a');rev=self.p()['rev']
        self.op('verify',id='a',seal=r['seal'])
        with self.assertRaises(ValueError):self.approve('a',rev=rev)
        self.approve('a')
        self.archive()
        if not shutil.which('git'):self.skipTest('Optional Git not installed')
        h=self.p()['candidate']
        file=self.root/'candidate.zip'
        file.write_bytes(self.op('download',candidate=h))
        repo=self.root/'repo'
        repo.mkdir()
        hooks=self.root/'no-hooks'
        hooks.mkdir()
        def git(*args):
            return subprocess.check_output(['git','-c','user.name=Test','-c','user.email=test@example.invalid',
                  '-c','commit.gpgsign=false','-c','core.hooksPath='+str(hooks),*args],cwd=repo).decode().strip()
        git('init','-q')
        git('commit','-q','--allow-empty','-m','base')
        base=git('rev-parse','HEAD')
        (repo/'a').mkdir()
        path=repo/'a/data.json'
        path.write_text('1')
        git('add','a/data.json');git('commit','-q','-m','candidate')
        tip=git('rev-parse','HEAD')
        self.assertEqual(check(repo,base,tip,file,h)['matched'],1)
        path.write_text('2')
        git('commit','-qam','changed')
        with self.assertRaises(ValueError):check(repo,base,tip,file,h)

